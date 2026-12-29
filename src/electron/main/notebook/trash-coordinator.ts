/**
 * Coordinates workspace-local Trash migration, retention scheduling, and
 * plugin activation checks for the notebook service.
 */

import { expiredTrashEntryIds } from '../../../core/storage/trash-retention.js';
import type { NotebookSettings } from '../../../core/features/index.js';
import type {
  DeletedPageDto,
  NotebookSnapshotDto,
  ResourceDeleteResultDto,
  TrashEntryDto
} from '../../../core/model/app.js';
import { asRelPath, pageContentPath, type RelPath } from '../../../core/model/paths.js';
import { removePageFiles, restoreDeletedPage, snapshotPage } from '../../../core/notebook/index.js';
import { NotebookError } from '../../../core/notebook/types.js';
import { migrateLegacyTrash } from '../adapters/trash-migration.js';
import { withStorageTransaction } from '../adapters/storage-transaction.js';
import type { TrashStore } from '../adapters/trash-store.js';
import { RouterError } from '../ipc/router.js';
import { deleteResourceOperation } from './resources.js';
import type { ActiveWorkspace } from './service.js';
import { TrashRetentionScheduler, type TrashRetentionSchedulerOptions } from './trash-retention.js';

/** Dependencies for per-workspace Trash coordination. */
export interface NotebookTrashCoordinatorOptions {
  /** Legacy app-data store used only for migration reads. */
  legacyStore: TrashStore;
  /** Resolve effective notebook settings/plugin activation. */
  settingsFor: (ws: ActiveWorkspace) => NotebookSettings;
  /** Report whether a workspace is still open. */
  isOpen: (ws: ActiveWorkspace) => boolean;
  /** Emit a non-fatal error toast. */
  onError: (message: string) => void;
  /** Optional scheduler timing overrides. */
  schedulerOptions?: TrashRetentionSchedulerOptions;
}

/** Hooks connecting Trash mutations to the active workspace service. */
export interface TrashMutationHooks {
  /** Suppress watcher echoes for paths changed by the operation. */
  suppress: (...paths: string[]) => void;
  /** Refresh workspace pages/index and emit the resulting snapshot. */
  refresh: () => Promise<void>;
  /** Return the current notebook snapshot. */
  snapshot: () => NotebookSnapshotDto;
}

/** Coordinates plugin-gated Trash operations and retention per workspace. */
export class NotebookTrashCoordinator {
  private readonly scheduler: TrashRetentionScheduler;
  private readonly now: () => number;

  constructor(private readonly options: NotebookTrashCoordinatorOptions) {
    this.scheduler = new TrashRetentionScheduler(options.schedulerOptions);
    this.now = options.schedulerOptions?.now ?? (() => Date.now());
  }

  /** Return whether the active notebook has the trash plugin enabled. */
  isActive(ws: ActiveWorkspace): boolean {
    return this.options.settingsFor(ws).plugins.active.has('trash');
  }

  /** Reject Trash operations when the active notebook disabled the plugin. */
  requireActive(ws: ActiveWorkspace): void {
    if (!this.isActive(ws)) {
      throw new RouterError('unsupported', 'The Trash plugin is disabled for this notebook');
    }
  }

  /** Resolve an explicit or current workspace and require active Trash. */
  resolveWorkspace(
    ws: ActiveWorkspace | undefined,
    current: () => ActiveWorkspace | null
  ): ActiveWorkspace {
    const target = ws ?? current();
    if (!target) throw new RouterError('unauthorized', 'Workspace is not authorized or not open');
    this.requireActive(target);
    return target;
  }

  /** Migrate legacy entries when active and start the open-workspace scheduler. */
  async prepareWorkspace(ws: ActiveWorkspace): Promise<string[]> {
    const notices: string[] = [];
    if (this.isActive(ws)) {
      try {
        const migrated = await withStorageTransaction(ws.storage, () =>
          migrateLegacyTrash({
            legacy: this.options.legacyStore,
            target: ws.trashStore,
            notebookRoot: ws.root
          })
        );
        if (migrated.failed > 0) notices.push('trash-migration-failed');
      } catch {
        notices.push('trash-migration-failed');
      }
    }
    await this.scheduler.onOpen(ws.record.id, () => this.runRetention(ws));
    return notices;
  }

  /** Stop retention timers for a disposed workspace. */
  stopWorkspace(ws: ActiveWorkspace): void {
    this.scheduler.stop(ws.record.id);
  }

  /** List the active notebook's Trash entries when its plugin is active. */
  async listTrash(
    ws: ActiveWorkspace | undefined,
    current: () => ActiveWorkspace | null
  ): Promise<TrashEntryDto[]> {
    const target = this.resolveWorkspace(ws, current);
    return target.trashStore.list() as Promise<TrashEntryDto[]>;
  }

  /** Remove one Trash entry from an active workspace. */
  async deleteTrash(
    wsOrId: ActiveWorkspace | string,
    maybeId: string | undefined,
    current: () => ActiveWorkspace | null
  ): Promise<void> {
    const target =
      typeof wsOrId === 'string'
        ? this.resolveWorkspace(undefined, current)
        : this.resolveWorkspace(wsOrId, current);
    const id = typeof wsOrId === 'string' ? wsOrId : maybeId;
    if (!id) throw new RouterError('invalid-path', 'Trash entry id is required');
    await withStorageTransaction(target.storage, () => target.trashStore.remove(id));
  }

  /** Empty the active workspace Trash. */
  async emptyTrash(
    ws: ActiveWorkspace | undefined,
    current: () => ActiveWorkspace | null
  ): Promise<void> {
    const target = this.resolveWorkspace(ws, current);
    await withStorageTransaction(target.storage, () => target.trashStore.empty());
  }

  /** Delete a page subtree, persisting a snapshot only while the plugin is active. */
  async deletePage(
    ws: ActiveWorkspace,
    basePath: RelPath,
    label: string,
    now: string,
    hooks: TrashMutationHooks
  ): Promise<{ deleted: DeletedPageDto; trashId: string | null }> {
    const snapshot = await snapshotPage(ws.storage, basePath);
    let trashId: string | null = null;
    await withStorageTransaction(ws.storage, async () => {
      if (this.isActive(ws)) {
        try {
          trashId = await ws.trashStore.persistPage(
            ws.root,
            basePath,
            snapshot.contentBytes,
            snapshot.directories,
            snapshot.files,
            label,
            now
          );
        } catch (error) {
          throw new RouterError(
            'io',
            `Could not persist deleted page to Trash: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        }
      }
      hooks.suppress(String(basePath), `${basePath}.md`);
      await removePageFiles(ws.storage, snapshot);
    });
    await hooks.refresh();
    return {
      deleted: {
        basePath: snapshot.basePath,
        contentBytes: snapshot.contentBytes,
        directories: snapshot.directories,
        files: snapshot.files
      },
      trashId
    };
  }

  /** Restore a page from a toast snapshot, consuming a persistent entry when present. */
  async restoreDeletedPage(
    ws: ActiveWorkspace,
    snapshot: DeletedPageDto,
    trashId: string | null | undefined,
    hooks: TrashMutationHooks
  ): Promise<NotebookSnapshotDto> {
    await withStorageTransaction(ws.storage, async () => {
      hooks.suppress(String(snapshot.basePath), `${snapshot.basePath}.md`);
      await restoreDeletedPage(ws.storage, {
        basePath: asRelPath(snapshot.basePath),
        contentBytes: snapshot.contentBytes,
        directories: snapshot.directories.map((d) => asRelPath(d)),
        files: snapshot.files.map((file) => ({
          relativePath: asRelPath(file.relativePath),
          bytes: file.bytes
        }))
      });
      if (typeof trashId === 'string' && trashId !== '') {
        await ws.trashStore.remove(trashId);
      }
    });
    await hooks.refresh();
    return hooks.snapshot();
  }

  /** Delete one resource through the plugin-gated persistent or memory-only path. */
  deleteResource(
    ws: ActiveWorkspace,
    basePath: string,
    relativePath: string,
    now: string,
    hooks: TrashMutationHooks
  ): Promise<ResourceDeleteResultDto> {
    return withStorageTransaction(ws.storage, () =>
      deleteResourceOperation(
        ws,
        this.isActive(ws) ? ws.trashStore : null,
        basePath,
        relativePath,
        now,
        hooks
      )
    );
  }

  /** Restore a resource from a memory-only or persistent deletion snapshot. */
  async restoreDeletedResource(
    ws: ActiveWorkspace,
    snapshot: ResourceDeleteResultDto['deleted'],
    trashId: string | null | undefined,
    hooks: TrashMutationHooks
  ): Promise<NotebookSnapshotDto> {
    let rel: RelPath;
    try {
      rel = asRelPath(snapshot.path);
    } catch {
      throw new RouterError('invalid-path', 'Invalid resource path', snapshot.path);
    }
    if ((await ws.storage.stat(rel)) !== null) {
      throw new RouterError('already-exists', 'Restore target already exists', rel);
    }
    await withStorageTransaction(ws.storage, async () => {
      hooks.suppress(String(rel));
      await ws.storage.writeExclusive(rel, snapshot.bytes, { createParents: true });
      if (typeof trashId === 'string' && trashId !== '') {
        await ws.trashStore.remove(trashId);
      }
    });
    await hooks.refresh();
    return hooks.snapshot();
  }

  /** Restore one persistent Trash page or resource entry into the active workspace. */
  async restoreTrashEntry(
    ws: ActiveWorkspace,
    id: string,
    hooks: TrashMutationHooks
  ): Promise<NotebookSnapshotDto> {
    this.requireActive(ws);
    const stored = await ws.trashStore.load(id);
    if (!stored) throw new RouterError('not-found', 'Trash entry not found');
    if (stored.entry.kind === 'resource') {
      if (!stored.entry.resourcePath) {
        throw new RouterError('not-found', 'Trash entry has no resource path');
      }
      const rel = asRelPath(stored.entry.resourcePath);
      if ((await ws.storage.stat(rel)) !== null) {
        throw new RouterError('already-exists', 'Restore target already exists', rel);
      }
      const bytes = await ws.trashStore.readPayload(id, stored.entry.resourcePath);
      await withStorageTransaction(ws.storage, async () => {
        hooks.suppress(String(rel));
        await ws.storage.writeExclusive(rel, bytes, { createParents: true });
        await ws.trashStore.remove(id);
      });
      await hooks.refresh();
      return hooks.snapshot();
    }
    const pageBase = asRelPath(stored.entry.pageBase);
    const contentRel = pageContentPath(pageBase);
    let contentBytes: Uint8Array | null = null;
    const files: { relativePath: RelPath; bytes: Uint8Array }[] = [];
    for (const file of stored.files) {
      const bytes = await ws.trashStore.readPayload(id, file);
      if (file === contentRel) contentBytes = bytes;
      else files.push({ relativePath: asRelPath(file), bytes });
    }
    try {
      await withStorageTransaction(ws.storage, async () => {
        hooks.suppress(String(pageBase), String(contentRel), ...stored.files);
        await restoreDeletedPage(ws.storage, {
          basePath: pageBase,
          contentBytes,
          directories: stored.directories.map((d) => asRelPath(d)),
          files
        });
        await ws.trashStore.remove(id);
      });
    } catch (error) {
      if (error instanceof NotebookError && error.code === 'already-exists') {
        throw new RouterError('already-exists', error.message, error.path);
      }
      throw error;
    }
    await hooks.refresh();
    return hooks.snapshot();
  }

  private async runRetention(ws: ActiveWorkspace): Promise<void> {
    if (!this.options.isOpen(ws) || !this.isActive(ws)) return;
    const token = ws.configLoad.config.trashRetention;
    if (!token) return;
    try {
      const entries = await ws.trashStore.list();
      const expired = expiredTrashEntryIds(entries, token, this.now());
      if (expired.length === 0) return;
      await withStorageTransaction(ws.storage, async () => {
        for (const id of expired) await ws.trashStore.remove(id);
      });
    } catch (error) {
      this.options.onError(
        `Could not empty expired Trash entries: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
}
