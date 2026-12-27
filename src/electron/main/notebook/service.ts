/**
 * Host notebook service: manages app preferences/state, active workspace
 * lifecycle, scanning/index cache, page reads/saves/mutations, link rewrites,
 * config/journals/trash/recovery, and background search/task jobs.
 */

import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { DEFAULT_CONFIG_TEMPLATE, type NotebookConfigLoad } from '../../../core/config/toml.js';
import { applyConfigEdit, type ConfigEdit } from '../../../core/config/edit.js';
import { classifyLink, rewriteLinks, type LinkResolution } from '../../../core/links/index.js';
import { parseNote } from '../../../core/document/note.js';
import {
  asRelPath,
  pageBaseFromContent,
  pageContentPath,
  remapPath,
  type RelPath,
  type WorkspaceId
} from '../../../core/model/index.js';
import type {
  AppPreferencesDto,
  ResourceDeleteResultDto,
  ResourceMutationResultDto,
  DeletedPageDto,
  NotebookConfigDto,
  NotebookOpenResult,
  NotebookSnapshotDto,
  OpenPageTarget,
  PagePropertiesDto,
  SavePageTagsResultDto,
  PageMutationResult,
  PageReadResult,
  PendingTasksDto,
  RecoverySnapshotDto,
  SavePageRequest,
  SavePageResult,
  TrashEntryDto
} from '../../../core/model/app.js';
import { lastPageFor, recordLastPage, recordRecentNotebook } from '../../../core/storage/state.js';
import type { AppPreferences } from '../../../core/storage/preferences.js';
import type { RecoverySnapshot } from '../../../core/storage/recovery.js';
import { resolveNotebookSettings } from '../../../core/features/index.js';
import {
  createNoteWithTemplate,
  createUntitledNoteWithTemplate,
  findPage,
  openJournalNote,
  pageDisplayTitle,
  planInitialPage,
  reconcileNotebook,
  removePageFiles,
  renamePage,
  resolveTemplateBody,
  restoreDeletedPage,
  scanNotebook,
  snapshotPage,
  movePage
} from '../../../core/notebook/index.js';
import { NotebookError } from '../../../core/notebook/types.js';
import { entryDays } from '../../../core/notebook/calendar.js';
import { collectPendingTasks, completeTask } from '../../../core/tasks/index.js';
import { saveIndexSnapshot } from '../../../core/search/index-cache.js';
import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import type { JobRequest, JobRunner } from '../../../core/ports/jobs.js';
import type { FileWatcher } from '../../../core/ports/watcher.js';
import type { PageNode } from '../../../core/model/types.js';
import type { IpcEventType } from '../../../core/model/ipc.js';
import { RouterError, type WorkspaceRecord, type WorkspaceRegistry } from '../ipc/router.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import type { NodePlatformPaths } from '../adapters/platform-paths.js';
import { TrashStore } from '../adapters/trash-store.js';
import { RecoveryStore } from '../adapters/recovery-store.js';
import { AppStateStore } from './state-store.js';
import { savePageOperation } from './save-page.js';
import { getPropertiesOperation, savePageTagsOperation } from './properties.js';
import {
  addResourcesOperation,
  deleteResourceOperation,
  listResourcesOperation,
  renameResourceOperation
} from './resources.js';
import {
  buildConfigDto,
  buildPageDtos,
  buildSnapshot,
  normalizeDiagnostics,
  nowIso
} from './presentation.js';
import { createActiveWorkspace } from './workspace.js';

/** Notification callback emitted to the renderer. */
export type EmitCallback = (
  type: IpcEventType,
  data?: unknown,
  requestId?: string,
  workspaceId?: WorkspaceId
) => void;

/** Minimal watcher surface used by the service. */
export interface ServiceWatcher extends FileWatcher {
  registerWorkspace?: (workspaceId: WorkspaceId, root: string) => void;
  suppress?: (workspaceId: WorkspaceId, relPath: string, durationMs?: number) => void;
}

/** Service construction options. */
export interface NotebookServiceOptions {
  registry: WorkspaceRegistry;
  paths: NodePlatformPaths;
  jobRunner: JobRunner;
  watcher?: ServiceWatcher;
  emit?: EmitCallback;
  onPreferencesChanged?: (preferences: AppPreferences) => void;
  /** When false, do not read/write recents, last-notebook, or last-page GUI state. */
  persistGuiState?: boolean;
}

/** Active workspace state. */
export interface ActiveWorkspace {
  record: WorkspaceRecord;
  storage: NodeStorageAdapter;
  root: string;
  workspaceKey: string;
  rawConfig: string | null;
  configLoad: NotebookConfigLoad;
  diagnostics: { key: string; kind: string }[];
  ignoredFolders: RelPath[];
  pages: PageNode[];
  titles: Map<string, string>;
  index: IndexSnapshot | null;
  generation: number;
  suppressUntil: number;
  stopWatcher: (() => void) | null;
}

/** Main-process notebook service. */
export class NotebookService {
  private readonly registry: WorkspaceRegistry;
  private readonly paths: NodePlatformPaths;
  private readonly jobRunner: JobRunner;
  private readonly watcher: ServiceWatcher | undefined;
  private emitCallback: EmitCallback | undefined;
  private onPreferencesChanged: ((preferences: AppPreferences) => void) | undefined;
  private readonly appState: AppStateStore;
  private readonly dataStorage: NodeStorageAdapter;
  private readonly cacheStorage: NodeStorageAdapter;
  private readonly trashStore: TrashStore;
  private readonly recoveryStore: RecoveryStore;
  private readonly persistGuiState: boolean;
  private readonly workspaces = new Map<string, ActiveWorkspace>();
  private currentId: WorkspaceId | null = null;

  constructor(options: NotebookServiceOptions) {
    this.registry = options.registry;
    this.paths = options.paths;
    this.jobRunner = options.jobRunner;
    this.watcher = options.watcher;
    this.emitCallback = options.emit;
    this.onPreferencesChanged = options.onPreferencesChanged;
    this.persistGuiState = options.persistGuiState ?? true;
    this.appState = new AppStateStore(this.paths);
    this.dataStorage = new NodeStorageAdapter(this.paths.rootPath('data'), { create: true });
    this.cacheStorage = new NodeStorageAdapter(this.paths.rootPath('cache'), { create: true });
    this.trashStore = new TrashStore(this.dataStorage);
    this.recoveryStore = new RecoveryStore(this.appState.stateStorage);
  }

  setEmitCallback(emit: EmitCallback): void {
    this.emitCallback = emit;
  }

  setPreferencesListener(listener: (preferences: AppPreferences) => void): void {
    this.onPreferencesChanged = listener;
  }

  /** Load persisted app preferences (falling back to defaults). */
  async init(): Promise<void> {
    await this.appState.init();
  }

  private get preferences(): AppPreferences {
    return this.appState.preferences;
  }

  private emit(
    type: IpcEventType,
    data?: unknown,
    requestId?: string,
    workspaceId?: WorkspaceId
  ): void {
    this.emitCallback?.(type, data, requestId, workspaceId);
  }

  readState() {
    return this.appState.readState();
  }

  writeState(state: Parameters<AppStateStore['writeState']>[0]) {
    return this.appState.writeState(state);
  }

  async loadPreferences(): Promise<AppPreferencesDto> {
    return this.appState.dto();
  }

  async savePreferences(input: {
    colorTheme?: string;
    requested?: Record<string, unknown>;
  }): Promise<AppPreferencesDto> {
    const dto = await this.appState.save(input);
    this.onPreferencesChanged?.(this.preferences);
    for (const ws of this.workspaces.values()) {
      ws.ignoredFolders = resolveNotebookSettings(
        this.preferences.requested,
        ws.configLoad.config
      ).ignoredFolders;
    }
    return dto;
  }

  private effectiveFor(ws: ActiveWorkspace) {
    return resolveNotebookSettings(this.preferences.requested, ws.configLoad.config);
  }

  private configDto(ws: ActiveWorkspace): NotebookConfigDto {
    return buildConfigDto(ws.configLoad.config, this.effectiveFor(ws), ws.diagnostics);
  }

  snapshot(ws: ActiveWorkspace): NotebookSnapshotDto {
    const pages = buildPageDtos(ws.pages, ws.titles, pageDisplayTitle);
    return buildSnapshot(
      {
        id: ws.record.id,
        root: ws.root,
        rootName: basename(ws.root),
        pages: ws.pages,
        titles: ws.titles,
        generation: ws.generation
      },
      this.configDto(ws),
      pages
    );
  }

  private async refreshWorkspace(ws: ActiveWorkspace): Promise<void> {
    const effective = this.effectiveFor(ws);
    ws.ignoredFolders = effective.ignoredFolders;
    const result = await reconcileNotebook(
      ws.storage,
      ws.workspaceKey,
      ws.ignoredFolders,
      ws.index,
      Date.now()
    );
    ws.pages = result.pages;
    ws.index = result.index;
    ws.titles = new Map(result.index.pages.map((page) => [String(page.basePath), page.title]));
    await saveIndexSnapshot(this.cacheStorage, ws.workspaceKey, result.index);
    ws.generation += 1;
  }

  private async validateRoot(rootInput: string, mode: 'open' | 'new'): Promise<string> {
    const absolute = resolve(rootInput);
    if (!existsSync(absolute))
      throw new RouterError('not-found', 'Notebook folder does not exist', rootInput);
    const link = lstatSync(absolute);
    if (link.isSymbolicLink())
      throw new RouterError('invalid-path', 'Notebook folder cannot be a symlink', rootInput);
    if (!link.isDirectory())
      throw new RouterError('invalid-path', 'Notebook path is not a folder', rootInput);
    if (basename(absolute).startsWith('.'))
      throw new RouterError('invalid-path', 'Notebook folder cannot be hidden', rootInput);
    const canonical = realpathSync(absolute);
    if (mode === 'new') {
      const storage = new NodeStorageAdapter(canonical);
      const pages = await scanNotebook(storage, []);
      if (pages.length > 0) {
        throw new RouterError(
          'already-exists',
          'New notebook folder must not contain pages',
          canonical
        );
      }
      const configPath = asRelPath('cartapacio.toml');
      if ((await storage.stat(configPath)) === null) {
        await storage.writeExclusive(configPath, new TextEncoder().encode(DEFAULT_CONFIG_TEMPLATE));
      }
    }
    return canonical;
  }

  private currentWorkspaceValue(): ActiveWorkspace | null {
    return this.currentId ? (this.workspaces.get(this.currentId) ?? null) : null;
  }

  private disposeWorkspace(ws: ActiveWorkspace): void {
    ws.stopWatcher?.();
    this.registry.remove(ws.record.id);
    this.workspaces.delete(ws.record.id);
    if (this.currentId === ws.record.id) this.currentId = null;
  }

  private closeCurrent(): void {
    const ws = this.currentWorkspaceValue();
    if (ws) this.disposeWorkspace(ws);
  }

  private async handleWatch(ws: ActiveWorkspace): Promise<void> {
    if (Date.now() < ws.suppressUntil) return;
    try {
      const previous = ws.generation;
      await this.refreshWorkspace(ws);
      if (ws.generation !== previous && this.persistGuiState && this.currentId === ws.record.id) {
        this.emit('notebook:changed', { snapshot: this.snapshot(ws) }, undefined, ws.record.id);
      }
    } catch (error) {
      this.emit('toast:error', {
        message: error instanceof Error ? error.message : 'Notebook refresh failed'
      });
    }
  }

  private async openCanonical(root: string): Promise<NotebookOpenResult> {
    if (this.persistGuiState) this.closeCurrent();
    else {
      const existing = [...this.workspaces.values()].find((candidate) => candidate.root === root);
      if (existing) return { snapshot: this.snapshot(existing), opened: null, notices: [] };
    }
    const storage = new NodeStorageAdapter(root);
    const record = this.registry.issue(root, storage);
    const ws = await createActiveWorkspace(record, root, storage, this.cacheStorage);
    this.workspaces.set(ws.record.id, ws);
    if (this.persistGuiState) this.currentId = ws.record.id;
    await this.refreshWorkspace(ws);
    if (this.watcher) {
      this.watcher.registerWorkspace?.(ws.record.id, ws.root);
      ws.stopWatcher = this.watcher.watch(ws.record.id, () => {
        void this.handleWatch(ws);
      });
    }
    if (!this.persistGuiState) {
      return { snapshot: this.snapshot(ws), opened: null, notices: [] };
    }
    const state = await this.readState();
    const now = nowIso();
    let target: OpenPageTarget | null = null;
    const notices: string[] = [];
    const remembered = lastPageFor(state, root);
    if (remembered) {
      const base = pageBaseFromContent(asRelPath(remembered));
      const page = base ? findPage(ws.pages, base) : null;
      if (base && page) {
        let valid = !page.hasContentFile;
        if (page.hasContentFile) {
          try {
            valid =
              parseNote(await ws.storage.readText(pageContentPath(base)), '', now, now) !== null;
          } catch {
            valid = false;
          }
        }
        if (valid)
          target = {
            basePath: base,
            contentPath: pageContentPath(base),
            draft: !page.hasContentFile
          };
      }
    }
    if (!target) {
      const plan = await planInitialPage(
        ws.storage,
        ws.pages,
        basename(root),
        ws.configLoad.config,
        now,
        ws.diagnostics.length,
        ws.ignoredFolders
      );
      notices.push(...plan.notices);
      if (plan.target.kind === 'open') {
        const base = pageBaseFromContent(plan.target.contentPath);
        if (base) {
          target = {
            basePath: base,
            contentPath: plan.target.contentPath,
            draft: plan.target.draft
          };
        }
      } else if (plan.target.kind === 'created') {
        await this.refreshWorkspace(ws);
        const base = pageBaseFromContent(plan.target.relativePath);
        if (base) {
          target = { basePath: base, contentPath: plan.target.relativePath, draft: true };
        }
      }
    }
    recordRecentNotebook(state, root);
    if (target) recordLastPage(state, root, target.contentPath);
    await this.writeState(state);
    return { snapshot: this.snapshot(ws), opened: target, notices };
  }

  async listRecent(): Promise<{ root: string; name: string }[]> {
    const state = await this.readState();
    return state.recentNotebooks
      .filter((entry) => {
        try {
          return statSync(entry.root).isDirectory();
        } catch {
          return false;
        }
      })
      .map((entry) => ({ root: entry.root, name: basename(entry.root) }));
  }

  async openNotebookPath(
    rootInput: string,
    mode: 'open' | 'new' = 'open'
  ): Promise<NotebookOpenResult> {
    const canonical = await this.validateRoot(rootInput, mode);
    return this.openCanonical(canonical);
  }

  /** Get current snapshot, restoring the last notebook if none is open. */
  async initialView(): Promise<NotebookOpenResult | null> {
    const active = this.currentWorkspaceValue();
    if (active) {
      return { snapshot: this.snapshot(active), opened: null, notices: [] };
    }
    const state = await this.readState();
    if (state.lastNotebook && existsSync(state.lastNotebook)) {
      try {
        return await this.openNotebookPath(state.lastNotebook, 'open');
      } catch {
        return null;
      }
    }
    return null;
  }

  requireWorkspace(workspaceId: WorkspaceId | null): ActiveWorkspace {
    const ws = workspaceId ? this.workspaces.get(workspaceId) : undefined;
    if (!ws) throw new RouterError('unauthorized', 'Workspace is not authorized or not open');
    return ws;
  }

  currentWorkspace(): ActiveWorkspace | null {
    return this.currentWorkspaceValue();
  }

  async refresh(ws: ActiveWorkspace): Promise<NotebookSnapshotDto> {
    await this.refreshWorkspace(ws);
    return this.snapshot(ws);
  }

  close(ws: ActiveWorkspace): void {
    this.disposeWorkspace(ws);
  }

  private async touchStateForPage(ws: ActiveWorkspace, contentPath: string): Promise<void> {
    if (!this.persistGuiState) return;
    const state = await this.readState();
    recordLastPage(state, ws.root, contentPath);
    await this.writeState(state);
  }

  async readPage(
    ws: ActiveWorkspace,
    contentPath: string,
    draftTitle?: string
  ): Promise<PageReadResult> {
    let rel: RelPath;
    try {
      rel = asRelPath(contentPath);
    } catch {
      throw new RouterError('invalid-path', 'Invalid page path');
    }
    if (!rel.endsWith('.md')) throw new RouterError('invalid-path', 'Page path must end in .md');
    const base = pageBaseFromContent(rel);
    if (!base) throw new RouterError('invalid-path', 'Invalid page path');
    const stat = await ws.storage.stat(rel);
    const now = nowIso();
    if (stat?.kind === 'file') {
      const text = await ws.storage.readText(rel);
      const note = parseNote(text, '', now, now);
      if (!note) throw new RouterError('not-a-note', 'Page is not a valid Cartapacio note', rel);
      await this.touchStateForPage(ws, rel);
      return {
        kind: 'content',
        contentPath: rel,
        basePath: base,
        title: note.title,
        displayTitle: pageDisplayTitle(note.title, base),
        body: note.body,
        created: note.created,
        updated: note.updated,
        baseline: await ws.storage.baseline(rel)
      };
    }
    const folder = await ws.storage.stat(base);
    const pending = folder?.kind === 'dir';
    if (pending) await this.touchStateForPage(ws, rel);
    const fallbackTitle = draftTitle?.trim() || '';
    const displayTitle = pageDisplayTitle(fallbackTitle, base);
    return {
      kind: 'draft',
      contentPath: rel,
      basePath: base,
      title: fallbackTitle,
      displayTitle,
      body: '',
      pending,
      draftKind: pending ? 'pending' : 'missing-link',
      baseline: null
    };
  }

  async savePage(ws: ActiveWorkspace, input: SavePageRequest): Promise<SavePageResult> {
    return savePageOperation(ws.storage, input, nowIso(), {
      suppress: () => {
        ws.suppressUntil = Date.now() + 800;
      },
      touch: (contentPath) => this.touchStateForPage(ws, String(contentPath))
    });
  }

  async templateBody(ws: ActiveWorkspace): Promise<string | null> {
    const config = ws.configLoad.config;
    const resolved = await resolveTemplateBody(ws.storage, config.pageTemplate, ws.ignoredFolders);
    return resolved.body;
  }

  async createUntitled(
    ws: ActiveWorkspace,
    parentBase: string | null
  ): Promise<PageMutationResult & { contentPath: RelPath }> {
    ws.suppressUntil = Date.now() + 800;
    const parent = parentBase ? asRelPath(parentBase) : null;
    const contentPath = await createUntitledNoteWithTemplate(
      ws.storage,
      parent,
      nowIso(),
      await this.templateBody(ws)
    );
    await this.refreshWorkspace(ws);
    await this.touchStateForPage(ws, contentPath);
    return { contentPath, snapshot: this.snapshot(ws) };
  }

  async createNamed(
    ws: ActiveWorkspace,
    parentBase: string | null,
    title: string
  ): Promise<PageMutationResult & { contentPath: RelPath }> {
    if (title.trim() === '') throw new RouterError('invalid-path', 'Title cannot be empty');
    ws.suppressUntil = Date.now() + 800;
    const parent = parentBase ? asRelPath(parentBase) : null;
    const contentPath = await createNoteWithTemplate(
      ws.storage,
      parent,
      title,
      nowIso(),
      await this.templateBody(ws)
    );
    await this.refreshWorkspace(ws);
    await this.touchStateForPage(ws, contentPath);
    return { contentPath, snapshot: this.snapshot(ws) };
  }

  private suppress(ws: ActiveWorkspace, ...paths: string[]): void {
    ws.suppressUntil = Date.now() + 800;
    for (const path of paths) this.watcher?.suppress?.(ws.record.id, path, 800);
  }

  async rename(
    ws: ActiveWorkspace,
    basePath: string,
    newTitle: string
  ): Promise<PageMutationResult> {
    const oldBase = asRelPath(basePath);
    const label = ws.titles.get(oldBase) ?? basename(oldBase);
    const now = nowIso();
    this.suppress(ws, String(oldBase), `${oldBase}.md`);
    const change = await renamePage(ws.storage, oldBase, newTitle, now);
    this.suppress(
      ws,
      String(change.oldBase),
      String(change.newBase),
      `${change.oldBase}.md`,
      `${change.newBase}.md`
    );
    const rewriteErrors = await rewriteLinks(
      ws.storage,
      change.oldBase,
      change.newBase,
      now,
      ws.ignoredFolders
    );
    await this.refreshWorkspace(ws);
    if (this.persistGuiState) {
      const state = await this.readState();
      const remember = lastPageFor(state, ws.root);
      if (remember) {
        const rememberedBase = pageBaseFromContent(asRelPath(remember));
        const mapped = rememberedBase
          ? remapPath(rememberedBase, change.oldBase, change.newBase)
          : null;
        if (mapped) recordLastPage(state, ws.root, pageContentPath(mapped));
        await this.writeState(state);
      }
    }
    void label;
    return {
      snapshot: this.snapshot(ws),
      change: { oldBase: change.oldBase, newBase: change.newBase },
      rewriteErrors: rewriteErrors.map((e) => ({
        notePath: String(e.notePath),
        message: e.message
      }))
    };
  }

  async move(
    ws: ActiveWorkspace,
    basePath: string,
    newParentBase: string | null
  ): Promise<PageMutationResult> {
    const base = asRelPath(basePath);
    const parent = newParentBase ? asRelPath(newParentBase) : null;
    const now = nowIso();
    this.suppress(ws, String(base), `${base}.md`);
    const change = await movePage(ws.storage, base, parent);
    this.suppress(
      ws,
      String(change.oldBase),
      String(change.newBase),
      `${change.oldBase}.md`,
      `${change.newBase}.md`
    );
    const rewriteErrors = await rewriteLinks(
      ws.storage,
      change.oldBase,
      change.newBase,
      now,
      ws.ignoredFolders
    );
    await this.refreshWorkspace(ws);
    if (this.persistGuiState) {
      const state = await this.readState();
      const remember = lastPageFor(state, ws.root);
      if (remember) {
        const rememberedBase = pageBaseFromContent(asRelPath(remember));
        const mapped = rememberedBase
          ? remapPath(rememberedBase, change.oldBase, change.newBase)
          : null;
        if (mapped) recordLastPage(state, ws.root, pageContentPath(mapped));
        await this.writeState(state);
      }
    }
    return {
      snapshot: this.snapshot(ws),
      change: { oldBase: change.oldBase, newBase: change.newBase },
      rewriteErrors: rewriteErrors.map((e) => ({
        notePath: String(e.notePath),
        message: e.message
      }))
    };
  }

  async deletePage(
    ws: ActiveWorkspace,
    basePath: string
  ): Promise<PageMutationResult & { deleted: DeletedPageDto; trashId: string }> {
    const base = asRelPath(basePath);
    const label = ws.titles.get(base) ?? basename(base);
    const snapshot = await snapshotPage(ws.storage, base);
    let trashId: string;
    try {
      trashId = await this.trashStore.persistPage(
        ws.root,
        base,
        snapshot.contentBytes,
        snapshot.directories,
        snapshot.files,
        label,
        nowIso()
      );
    } catch (error) {
      throw new RouterError(
        'io',
        `Could not persist deleted page to Trash: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    this.suppress(ws, String(base), `${base}.md`);
    await removePageFiles(ws.storage, snapshot);
    await this.refreshWorkspace(ws);
    return {
      snapshot: this.snapshot(ws),
      deleted: {
        basePath: snapshot.basePath,
        contentBytes: snapshot.contentBytes,
        directories: snapshot.directories,
        files: snapshot.files
      },
      trashId
    };
  }

  async restoreDeleted(
    ws: ActiveWorkspace,
    snapshot: DeletedPageDto,
    trashId?: string
  ): Promise<NotebookSnapshotDto> {
    this.suppress(ws, String(snapshot.basePath), `${snapshot.basePath}.md`);
    await restoreDeletedPage(ws.storage, {
      basePath: asRelPath(snapshot.basePath),
      contentBytes: snapshot.contentBytes,
      directories: snapshot.directories.map((d) => asRelPath(d)),
      files: snapshot.files.map((file) => ({
        relativePath: asRelPath(file.relativePath),
        bytes: file.bytes
      }))
    });
    if (trashId) await this.trashStore.remove(trashId);
    await this.refreshWorkspace(ws);
    return this.snapshot(ws);
  }

  async restoreTrashEntry(ws: ActiveWorkspace, id: string): Promise<NotebookSnapshotDto> {
    const stored = await this.trashStore.load(id);
    if (!stored) throw new RouterError('not-found', 'Trash entry not found');
    if (stored.entry.kind === 'resource') {
      if (!stored.entry.resourcePath) {
        throw new RouterError('not-found', 'Trash entry has no resource path');
      }
      const rel = asRelPath(stored.entry.resourcePath);
      if ((await ws.storage.stat(rel)) !== null) {
        throw new RouterError('already-exists', 'Restore target already exists', rel);
      }
      const bytes = await this.trashStore.readPayload(id, stored.entry.resourcePath);
      this.suppress(ws, String(rel));
      await ws.storage.writeExclusive(rel, bytes, { createParents: true });
      await this.trashStore.remove(id);
      await this.refreshWorkspace(ws);
      return this.snapshot(ws);
    }
    const pageBase = asRelPath(stored.entry.pageBase);
    const contentRel = pageContentPath(pageBase);
    let contentBytes: Uint8Array | null = null;
    const files: { relativePath: RelPath; bytes: Uint8Array }[] = [];
    for (const file of stored.files) {
      const bytes = await this.trashStore.readPayload(id, file);
      if (file === contentRel) contentBytes = bytes;
      else files.push({ relativePath: asRelPath(file), bytes });
    }
    this.suppress(ws, String(pageBase), String(contentRel), ...stored.files);
    try {
      await restoreDeletedPage(ws.storage, {
        basePath: pageBase,
        contentBytes,
        directories: stored.directories.map((d) => asRelPath(d)),
        files
      });
    } catch (error) {
      if (error instanceof NotebookError && error.code === 'already-exists') {
        throw new RouterError('already-exists', error.message, error.path);
      }
      throw error;
    }
    await this.trashStore.remove(id);
    await this.refreshWorkspace(ws);
    return this.snapshot(ws);
  }

  async listResources(
    ws: ActiveWorkspace,
    basePath: string
  ): Promise<ResourceMutationResultDto['resources']> {
    return listResourcesOperation(ws, basePath);
  }

  async addResources(
    ws: ActiveWorkspace,
    basePath: string,
    files: readonly { name: string; bytes: Uint8Array }[],
    title?: string
  ): Promise<ResourceMutationResultDto & { cancelled?: boolean }> {
    return addResourcesOperation(ws, basePath, files, title, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
  }

  async renameResource(
    ws: ActiveWorkspace,
    basePath: string,
    relativePath: string,
    newName: string
  ): Promise<ResourceMutationResultDto> {
    return renameResourceOperation(ws, basePath, relativePath, newName, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
  }

  async deleteResource(
    ws: ActiveWorkspace,
    basePath: string,
    relativePath: string
  ): Promise<ResourceDeleteResultDto> {
    return deleteResourceOperation(ws, this.trashStore, basePath, relativePath, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
  }

  async pageProperties(ws: ActiveWorkspace, basePath: string): Promise<PagePropertiesDto> {
    return getPropertiesOperation(ws, basePath);
  }

  async savePageTags(
    ws: ActiveWorkspace,
    basePath: string,
    tags: readonly string[]
  ): Promise<SavePageTagsResultDto> {
    return savePageTagsOperation(ws, basePath, tags, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
  }

  async listTrash(): Promise<TrashEntryDto[]> {
    return this.trashStore.list() as Promise<TrashEntryDto[]>;
  }

  async deleteTrash(id: string): Promise<void> {
    await this.trashStore.remove(id);
  }

  async emptyTrash(): Promise<void> {
    await this.trashStore.empty();
  }

  async classify(
    ws: ActiveWorkspace,
    pagePath: string,
    destinations: string[]
  ): Promise<Record<string, LinkResolution>> {
    const current = asRelPath(pagePath);
    const result: Record<string, LinkResolution> = {};
    for (const destination of destinations) {
      result[destination] = await classifyLink(ws.storage, current, destination, ws.ignoredFolders);
    }
    return result;
  }

  async completeTask(
    ws: ActiveWorkspace,
    notePath: string,
    start: number,
    end: number
  ): Promise<{ ok: true }> {
    this.suppress(ws, notePath);
    await completeTask(ws.storage, asRelPath(notePath), start, end, nowIso());
    await this.refreshWorkspace(ws);
    return { ok: true };
  }

  async updateConfig(
    ws: ActiveWorkspace,
    edit: ConfigEdit
  ): Promise<NotebookSnapshotDto & { changed: boolean }> {
    const result = applyConfigEdit(ws.rawConfig, edit);
    if (!result.ok) throw new RouterError('invalid-path', result.error.message, result.error.key);
    if (result.changed) {
      const path = asRelPath('cartapacio.toml');
      const bytes = new TextEncoder().encode(result.contents);
      this.suppress(ws, 'cartapacio.toml');
      const existing = await ws.storage.stat(path);
      if (existing?.kind === 'file') {
        const baseline = await ws.storage.baseline(path);
        await ws.storage.writeAtomic(path, bytes, { expected: baseline, preserveMode: true });
      } else if (existing === null) {
        await ws.storage.writeExclusive(path, bytes);
      } else {
        throw new RouterError(
          'invalid-path',
          'Notebook configuration is not a regular file',
          'cartapacio.toml'
        );
      }
      ws.rawConfig = result.contents;
      ws.configLoad = result.load;
      ws.diagnostics = normalizeDiagnostics(result.load);
      await this.refreshWorkspace(ws);
    }
    return { ...this.snapshot(ws), changed: result.changed };
  }

  async openJournal(
    ws: ActiveWorkspace,
    year: number,
    month: number,
    day: number
  ): Promise<{ relativePath: RelPath; created: boolean; snapshot: NotebookSnapshotDto }> {
    const config = ws.configLoad.config;
    const settings = this.effectiveFor(ws);
    const template = await this.templateBody(ws);
    this.suppress(ws, String(settings.journalFolder));
    const opened = await openJournalNote(
      ws.storage,
      String(settings.journalFolder ?? config.journalFolder ?? 'Journal'),
      { year, month, day },
      nowIso(),
      template
    );
    await this.refreshWorkspace(ws);
    await this.touchStateForPage(ws, opened.relativePath);
    return { ...opened, snapshot: this.snapshot(ws) };
  }

  async journalCalendar(ws: ActiveWorkspace, year: number, month: number): Promise<string[]> {
    const settings = this.effectiveFor(ws);
    const days = await entryDays(ws.storage, String(settings.journalFolder), year, month);
    return [...days].sort();
  }

  async captureRecovery(snapshot: RecoverySnapshot): Promise<void> {
    await this.recoveryStore.capture(snapshot);
  }

  async listRecovery(): Promise<RecoverySnapshotDto[]> {
    return (await this.recoveryStore.listValid()).map((s) => ({ ...s }));
  }

  async discardRecovery(notebookRoot: string, relativePath: string): Promise<void> {
    await this.recoveryStore.discard(notebookRoot, relativePath);
  }

  async collectTasks(ws: ActiveWorkspace): Promise<PendingTasksDto> {
    const pages = await scanNotebook(ws.storage, ws.ignoredFolders);
    const result = await collectPendingTasks(ws.storage, pages);
    return {
      tasks: result.tasks.map((t) => ({
        noteRelativePath: t.noteRelativePath,
        noteTitle: t.noteTitle,
        text: t.text,
        markerStart: t.markerStart,
        markerEnd: t.markerEnd
      })),
      skippedNotes: result.skippedNotes.map(String)
    };
  }

  /** Start a streaming search job; calls onBatch and onDone outside the handler return. */
  startSearch(
    ws: ActiveWorkspace,
    requestId: string,
    query: string,
    generation: number,
    hooks: {
      onBatch: (batch: unknown) => void;
      onDone: (info: { generation: number; error?: string }) => void;
      registerCancel: (cancel: () => void) => void;
    }
  ): { started: true; requestId: string } {
    const request: JobRequest<unknown> = {
      requestId,
      kind: 'search',
      workspaceId: ws.record.id,
      input: {
        root: ws.root,
        query,
        generation,
        ignoredFolders: ws.ignoredFolders.map(String)
      }
    };
    const handle = this.jobRunner.run(request, {
      onBatch: (batch) => hooks.onBatch(batch)
    });
    hooks.registerCancel(() => {
      handle.cancel();
      this.jobRunner.cancel(requestId);
    });
    void handle.result
      .then(() => hooks.onDone({ generation }))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'cancelled') return;
        hooks.onDone({ generation, error: message });
      });
    return { started: true, requestId };
  }
}
