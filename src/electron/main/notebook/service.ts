/**
 * Host notebook service: manages app preferences/state, active workspace
 * lifecycle, scanning/index cache, page reads/saves/mutations, link rewrites,
 * config/journals/trash/recovery, and background search/task jobs.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { NotebookConfigLoad } from '../../../core/config/toml.js';
import { applyConfigEdit, type ConfigEdit } from '../../../core/config/edit.js';
import { classifyLink, type LinkResolution } from '../../../core/links/index.js';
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
  NotebookStartupNoticeResult,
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
  pageEditableTitle,
  planInitialPage,
  reconcileNotebook,
  resolveTemplateBody,
  type WorkspaceIndex
} from '../../../core/notebook/index.js';
import { entryDays } from '../../../core/notebook/calendar.js';
import { completeTask } from '../../../core/tasks/index.js';
import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import type { JobRequest, JobRunner } from '../../../core/ports/jobs.js';
import type { FileWatcher } from '../../../core/ports/watcher.js';
import type { StorageAdapter } from '../../../core/ports/storage.js';
import type { PageNode } from '../../../core/model/types.js';
import type { ScanMetadataCache } from '../../../core/notebook/scan.js';
import type { IpcEventType } from '../../../core/model/ipc.js';
import { RouterError, type WorkspaceRecord, type WorkspaceRegistry } from '../ipc/router.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import type { NodePlatformPaths } from '../adapters/platform-paths.js';
import { TrashStore } from '../adapters/trash-store.js';
import { LegacyTrashArea } from '../adapters/folder-trash-area.js';
import { ZipStorageAdapter } from '../adapters/zip-storage.js';
import { RecoveryStore } from '../adapters/recovery-store.js';
import { RecoveryCoordinator } from './recovery-coordinator.js';
import { resolveValidatedAsset } from '../adapters/opener.js';
import { withStorageTransaction } from '../adapters/storage-transaction.js';
import type { TrashRetentionSchedulerOptions } from './trash-retention.js';
import { NotebookTrashCoordinator } from './trash-coordinator.js';
import { AppStateStore } from './state-store.js';
import { savePageOperation } from './save-page.js';
import { getPropertiesOperation, savePageTagsOperation } from './properties.js';
import {
  addResourcesOperation,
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
import {
  applySavedPageState,
  collectWorkspacePendingTasks,
  createActiveWorkspace,
  syncWorkspaceIndex
} from './workspace.js';
import { IndexCacheWriter, indexSnapshotChanged } from './index-cache-writer.js';
import { WatchRecovery } from './watch-recovery.js';
import { validateNotebookRoot } from './root-validation.js';
import {
  createArchiveWorkspace,
  openArchiveWorkspace,
  openFolderWorkspace,
  recentNotebookEntry,
  recentNotebookExists,
  workspaceDisplayName,
  type OpenedWorkspace,
  type WorkspaceKind
} from './workspace-storage.js';
import { watchArchiveWorkspace } from './archive-watcher.js';
import { movePageOperation, renamePageOperation } from './page-mutations.js';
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
  /** Optional clock/interval overrides for Trash retention scheduler tests. */
  trashRetentionOptions?: TrashRetentionSchedulerOptions;
  /** Called when a workspace is disposed (used to clean temporary assets). */
  onWorkspaceDisposed?: (workspaceId: WorkspaceId) => void;
}

/** Active workspace state. */
export interface ActiveWorkspace {
  record: WorkspaceRecord;
  storage: StorageAdapter;
  root: string;
  kind: WorkspaceKind;
  closeWorkspace: () => void;
  workspaceKey: string;
  rawConfig: string | null;
  configLoad: NotebookConfigLoad;
  diagnostics: { key: string; kind: string }[];
  ignoredFolders: RelPath[];
  pages: PageNode[];
  titles: Map<string, string>;
  index: IndexSnapshot | null;
  scanCache: ScanMetadataCache;
  workspaceIndex: WorkspaceIndex;
  generation: number;
  suppressUntil: number;
  stopWatcher: (() => void) | null;
  trashStore: TrashStore;
  archiveExternallyChanged?: boolean;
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
  private readonly indexCacheWriter: IndexCacheWriter;
  private readonly trash: NotebookTrashCoordinator;
  private readonly recoveryCoordinator: RecoveryCoordinator;
  private readonly persistGuiState: boolean;
  private readonly onWorkspaceDisposed: ((workspaceId: WorkspaceId) => void) | undefined;
  private readonly workspaces = new Map<string, ActiveWorkspace>();
  private readonly watchRecovery: WatchRecovery<ActiveWorkspace>;
  private currentId: WorkspaceId | null = null;

  constructor(options: NotebookServiceOptions) {
    this.registry = options.registry;
    this.paths = options.paths;
    this.jobRunner = options.jobRunner;
    this.watcher = options.watcher;
    this.emitCallback = options.emit;
    this.onPreferencesChanged = options.onPreferencesChanged;
    this.persistGuiState = options.persistGuiState ?? true;
    this.onWorkspaceDisposed = options.onWorkspaceDisposed;
    this.appState = new AppStateStore(this.paths);
    this.dataStorage = new NodeStorageAdapter(this.paths.rootPath('data'), { create: true });
    this.cacheStorage = new NodeStorageAdapter(this.paths.rootPath('cache'), { create: true });
    this.indexCacheWriter = new IndexCacheWriter(this.jobRunner, this.cacheStorage.root);
    this.trash = new NotebookTrashCoordinator({
      legacyStore: new TrashStore(new LegacyTrashArea(this.dataStorage), 'trash/entries'),
      settingsFor: (ws) => this.effectiveFor(ws),
      isOpen: (ws) => this.workspaces.has(ws.record.id),
      onError: (message) => this.emit('toast:error', { message }),
      ...(options.trashRetentionOptions ? { schedulerOptions: options.trashRetentionOptions } : {})
    });
    this.recoveryCoordinator = new RecoveryCoordinator({
      store: new RecoveryStore(this.appState.stateStorage),
      jobRunner: this.jobRunner,
      stateRoot: this.appState.stateStorage.root
    });
    this.watchRecovery = new WatchRecovery({
      run: (ws, force) => this.handleWatch(ws, force)
    });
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
        rootName: workspaceDisplayName(ws.root, ws.kind),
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
      Date.now(),
      { cache: ws.scanCache }
    );
    const shouldPersistIndex = indexSnapshotChanged(ws.index, result.index, result.updatedEntries);
    ws.pages = result.pages;
    ws.index = result.index;
    ws.titles = new Map(result.index.pages.map((page) => [String(page.basePath), page.title]));
    if (shouldPersistIndex) {
      this.indexCacheWriter.schedule(ws.record.id, ws.workspaceKey, result.index);
    }
    await syncWorkspaceIndex(ws, result.pages, effective.plugins.active.has('github-markdown'));
    ws.generation += 1;
  }

  private currentWorkspaceValue(): ActiveWorkspace | null {
    return this.currentId ? (this.workspaces.get(this.currentId) ?? null) : null;
  }

  private disposeWorkspace(ws: ActiveWorkspace): void {
    this.trash.stopWorkspace(ws);
    this.watchRecovery.dispose(ws);
    ws.stopWatcher?.();
    ws.closeWorkspace();
    this.onWorkspaceDisposed?.(ws.record.id);
    this.registry.remove(ws.record.id);
    this.workspaces.delete(ws.record.id);
    if (this.currentId === ws.record.id) this.currentId = null;
  }

  private closeCurrent(): void {
    const ws = this.currentWorkspaceValue();
    if (ws) this.disposeWorkspace(ws);
  }

  private async handleWatch(ws: ActiveWorkspace, force = false): Promise<void> {
    if (!this.workspaces.has(ws.record.id)) return;
    if (!force && Date.now() < ws.suppressUntil) return;
    if (ws.storage instanceof NodeStorageAdapter) ws.storage.invalidateHashes();
    try {
      const previous = ws.generation;
      await this.refreshWorkspace(ws);
      if (!this.workspaces.has(ws.record.id)) return;
      if (ws.generation !== previous && this.persistGuiState && this.currentId === ws.record.id) {
        this.emit('notebook:changed', { snapshot: this.snapshot(ws) }, undefined, ws.record.id);
      }
    } catch (error) {
      if (!this.workspaces.has(ws.record.id)) return;
      this.emit('toast:error', {
        message: error instanceof Error ? error.message : 'Notebook refresh failed'
      });
    }
  }

  private async handleArchiveExternalChange(ws: ActiveWorkspace): Promise<void> {
    if (!this.workspaces.has(ws.record.id)) return;
    await (ws.storage as ZipStorageAdapter).reload();
    ws.archiveExternallyChanged = true;
    await this.handleWatch(ws, true);
  }

  private async openCanonical(
    root: string,
    kind: WorkspaceKind,
    handle: OpenedWorkspace
  ): Promise<NotebookOpenResult> {
    if (this.persistGuiState) this.closeCurrent();
    else {
      const existing = [...this.workspaces.values()].find((candidate) => candidate.root === root);
      if (existing) {
        handle.close();
        return { snapshot: this.snapshot(existing), opened: null, notices: [] };
      }
    }
    const record = this.registry.issue(root, handle.storage, kind);
    const ws = await createActiveWorkspace(
      record,
      root,
      handle.storage,
      this.cacheStorage,
      handle.trashStore,
      kind,
      handle.close
    );
    this.workspaces.set(ws.record.id, ws);
    if (this.persistGuiState) this.currentId = ws.record.id;
    await this.refreshWorkspace(ws);
    const notices = await this.trash.prepareWorkspace(ws);
    if (ws.kind === 'archive' && this.persistGuiState) {
      ws.stopWatcher = watchArchiveWorkspace(
        ws,
        (target) => this.handleArchiveExternalChange(target),
        (message) => this.emit('toast:error', { message })
      );
    } else if (ws.kind === 'folder' && this.watcher) {
      this.watcher.registerWorkspace?.(ws.record.id, ws.root);
      ws.stopWatcher = this.watcher.watch(
        ws.record.id,
        () => this.watchRecovery.schedule(ws),
        () => this.watchRecovery.schedule(ws, true)
      );
    }
    if (!this.persistGuiState) {
      return { snapshot: this.snapshot(ws), opened: null, notices };
    }
    const state = await this.readState();
    const now = nowIso();
    let target: OpenPageTarget | null = null;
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
        workspaceDisplayName(root, kind),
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
      .filter((entry) => recentNotebookExists(entry.root))
      .map((entry) => recentNotebookEntry(entry.root));
  }

  async openNotebookPath(
    rootInput: string,
    mode: 'open' | 'new' = 'open'
  ): Promise<NotebookOpenResult> {
    const { canonical, kind, notices } = await validateNotebookRoot(rootInput, mode);
    let handle: OpenedWorkspace;
    try {
      if (kind === 'archive') {
        handle =
          mode === 'new'
            ? await createArchiveWorkspace(canonical)
            : await openArchiveWorkspace(canonical);
      } else {
        handle = await openFolderWorkspace(canonical);
      }
    } catch (error) {
      if (error instanceof RouterError) throw error;
      throw new RouterError(
        'io',
        error instanceof Error ? error.message : 'Could not open notebook workspace',
        rootInput
      );
    }
    let result: NotebookOpenResult;
    try {
      result = await this.openCanonical(canonical, kind, handle);
    } catch (error) {
      handle.close();
      throw error;
    }
    return notices.length === 0 ? result : { ...result, notices: [...notices, ...result.notices] };
  }

  /** Get current snapshot, restoring the last notebook if none is open. */
  async initialView(): Promise<NotebookOpenResult | NotebookStartupNoticeResult | null> {
    const active = this.currentWorkspaceValue();
    if (active) {
      return { snapshot: this.snapshot(active), opened: null, notices: [] };
    }
    if (!this.persistGuiState) return null;
    const state = await this.readState();
    if (state.lastNotebook) {
      if (!existsSync(state.lastNotebook)) {
        return { snapshot: null, opened: null, notices: ['last-notebook-unavailable'] };
      }
      try {
        return await this.openNotebookPath(state.lastNotebook, 'open');
      } catch {
        return { snapshot: null, opened: null, notices: ['last-notebook-unavailable'] };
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
    if (ws.kind === 'archive') ws.archiveExternallyChanged = false;
    if (stat?.kind === 'file') {
      const text = await ws.storage.readText(rel);
      const note = parseNote(text, '', now, now);
      if (!note) throw new RouterError('not-a-note', 'Page is not a valid Cartapacio note', rel);
      await this.touchStateForPage(ws, rel);
      const displayTitle = pageDisplayTitle(base);
      return {
        kind: 'content',
        contentPath: rel,
        basePath: base,
        title: pageEditableTitle(base),
        displayTitle,
        body: note.body,
        created: note.created,
        updated: note.updated,
        baseline: await ws.storage.baseline(rel)
      };
    }
    const folder = await ws.storage.stat(base);
    const pending = folder?.kind === 'dir';
    if (pending) await this.touchStateForPage(ws, rel);
    void draftTitle;
    const displayTitle = pageDisplayTitle(base);
    return {
      kind: 'draft',
      contentPath: rel,
      basePath: base,
      title: pageEditableTitle(base),
      displayTitle,
      body: '',
      pending,
      draftKind: pending ? 'pending' : 'missing-link',
      baseline: null
    };
  }

  async savePage(ws: ActiveWorkspace, input: SavePageRequest): Promise<SavePageResult> {
    if (ws.kind === 'archive' && ws.archiveExternallyChanged === true && input.force !== true) {
      return { status: 'conflict', conflict: 'modified-note' };
    }
    try {
      const result = await withStorageTransaction(ws.storage, () =>
        savePageOperation(ws.storage, input, nowIso(), {
          suppress: () => {
            ws.suppressUntil = Date.now() + 800;
          },
          touch: (contentPath) => this.touchStateForPage(ws, String(contentPath))
        })
      );
      if (result.status === 'saved') applySavedPageState(ws, result);
      return result;
    } catch (error) {
      if (ws.kind === 'archive' && error instanceof Error && error.message.includes('ECONFLICT')) {
        ws.archiveExternallyChanged = true;
        return { status: 'conflict', conflict: 'modified-note' };
      }
      throw error;
    }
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
    const template = await this.templateBody(ws);
    const contentPath = await withStorageTransaction(ws.storage, () =>
      createUntitledNoteWithTemplate(ws.storage, parent, nowIso(), template)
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
    const template = await this.templateBody(ws);
    const contentPath = await withStorageTransaction(ws.storage, () =>
      createNoteWithTemplate(ws.storage, parent, title, nowIso(), template)
    );
    await this.refreshWorkspace(ws);
    await this.touchStateForPage(ws, contentPath);
    return { contentPath, snapshot: this.snapshot(ws) };
  }

  private suppress(ws: ActiveWorkspace, ...paths: string[]): void {
    ws.suppressUntil = Date.now() + 800;
    for (const path of paths) this.watcher?.suppress?.(ws.record.id, path, 800);
  }

  private async rememberMovedPage(
    ws: ActiveWorkspace,
    oldBase: RelPath,
    newBase: RelPath
  ): Promise<void> {
    if (!this.persistGuiState) return;
    const state = await this.readState();
    const remember = lastPageFor(state, ws.root);
    if (!remember) return;
    const rememberedBase = pageBaseFromContent(asRelPath(remember));
    const mapped = rememberedBase ? remapPath(rememberedBase, oldBase, newBase) : null;
    if (mapped) recordLastPage(state, ws.root, pageContentPath(mapped));
    await this.writeState(state);
  }

  private pageMutationResult(
    outcome: Awaited<ReturnType<typeof renamePageOperation>>
  ): PageMutationResult {
    return {
      snapshot: outcome.snapshot,
      change: { oldBase: outcome.oldBase, newBase: outcome.newBase },
      rewriteErrors: outcome.rewriteErrors.map((e) => ({
        notePath: String(e.notePath),
        message: e.message
      }))
    };
  }

  async rename(
    ws: ActiveWorkspace,
    basePath: string,
    newTitle: string
  ): Promise<PageMutationResult> {
    const outcome = await renamePageOperation(ws, basePath, newTitle, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
    await this.rememberMovedPage(ws, outcome.oldBase, outcome.newBase);
    return this.pageMutationResult(outcome);
  }

  async move(
    ws: ActiveWorkspace,
    basePath: string,
    newParentBase: string | null
  ): Promise<PageMutationResult> {
    const outcome = await movePageOperation(ws, basePath, newParentBase, nowIso(), {
      suppress: (...paths) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    });
    await this.rememberMovedPage(ws, outcome.oldBase, outcome.newBase);
    return this.pageMutationResult(outcome);
  }

  async deletePage(
    ws: ActiveWorkspace,
    basePath: string
  ): Promise<PageMutationResult & { deleted: DeletedPageDto; trashId: string | null }> {
    const base = asRelPath(basePath);
    const label = ws.titles.get(base) ?? basename(base);
    const deleted = await this.trash.deletePage(ws, base, label, nowIso(), this.trashHooks(ws));
    return { snapshot: this.snapshot(ws), ...deleted };
  }

  async restoreDeleted(
    ws: ActiveWorkspace,
    snapshot: DeletedPageDto,
    trashId?: string | null
  ): Promise<NotebookSnapshotDto> {
    return this.trash.restoreDeletedPage(ws, snapshot, trashId, this.trashHooks(ws));
  }

  async restoreTrashEntry(ws: ActiveWorkspace, id: string): Promise<NotebookSnapshotDto> {
    return this.trash.restoreTrashEntry(ws, id, this.trashHooks(ws));
  }

  private trashHooks(ws: ActiveWorkspace) {
    return {
      suppress: (...paths: string[]) => this.suppress(ws, ...paths),
      refresh: () => this.refreshWorkspace(ws),
      snapshot: () => this.snapshot(ws)
    };
  }

  /** Read validated asset bytes from a folder or archive workspace. */
  async readWorkspaceAsset(workspaceId: WorkspaceId, rel: RelPath): Promise<Uint8Array | null> {
    const ws = this.workspaces.get(workspaceId);
    if (!ws) return null;
    if (ws.kind === 'folder') {
      const { absolute } = resolveValidatedAsset(ws.root, rel);
      return new Uint8Array(readFileSync(absolute));
    }
    const stat = await ws.storage.stat(rel);
    if (!stat || stat.kind !== 'file') return null;
    if (stat.size > 64 * 1024 * 1024) throw new Error('Asset exceeds maximum size');
    return ws.storage.readBytes(rel);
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
    return withStorageTransaction(ws.storage, () =>
      addResourcesOperation(ws, basePath, files, title, nowIso(), this.trashHooks(ws))
    );
  }

  async renameResource(
    ws: ActiveWorkspace,
    basePath: string,
    relativePath: string,
    newName: string
  ): Promise<ResourceMutationResultDto> {
    return withStorageTransaction(ws.storage, () =>
      renameResourceOperation(ws, basePath, relativePath, newName, nowIso(), this.trashHooks(ws))
    );
  }

  async deleteResource(
    ws: ActiveWorkspace,
    basePath: string,
    relativePath: string
  ): Promise<ResourceDeleteResultDto> {
    return this.trash.deleteResource(ws, basePath, relativePath, nowIso(), this.trashHooks(ws));
  }

  async restoreDeletedResource(
    ws: ActiveWorkspace,
    snapshot: ResourceDeleteResultDto['deleted'],
    trashId?: string | null
  ): Promise<NotebookSnapshotDto> {
    return this.trash.restoreDeletedResource(ws, snapshot, trashId, this.trashHooks(ws));
  }

  async pageProperties(ws: ActiveWorkspace, basePath: string): Promise<PagePropertiesDto> {
    return getPropertiesOperation(ws, basePath, {
      githubMarkdown: this.effectiveFor(ws).plugins.active.has('github-markdown')
    });
  }

  async savePageTags(
    ws: ActiveWorkspace,
    basePath: string,
    tags: readonly string[]
  ): Promise<SavePageTagsResultDto> {
    return withStorageTransaction(ws.storage, () =>
      savePageTagsOperation(ws, basePath, tags, nowIso(), {
        suppress: (...paths) => this.suppress(ws, ...paths),
        refresh: () => this.refreshWorkspace(ws),
        snapshot: () => this.snapshot(ws),
        githubMarkdown: this.effectiveFor(ws).plugins.active.has('github-markdown')
      })
    );
  }

  async listTrash(ws?: ActiveWorkspace): Promise<TrashEntryDto[]> {
    return this.trash.listTrash(ws, () => this.currentWorkspaceValue());
  }

  async deleteTrash(wsOrId: ActiveWorkspace | string, maybeId?: string): Promise<void> {
    await this.trash.deleteTrash(wsOrId, maybeId, () => this.currentWorkspaceValue());
  }

  async emptyTrash(ws?: ActiveWorkspace): Promise<void> {
    await this.trash.emptyTrash(ws, () => this.currentWorkspaceValue());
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
    await withStorageTransaction(ws.storage, () =>
      completeTask(ws.storage, asRelPath(notePath), start, end, nowIso())
    );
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
      await withStorageTransaction(ws.storage, async () => {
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
      });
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
    const opened = await withStorageTransaction(ws.storage, () =>
      openJournalNote(
        ws.storage,
        String(settings.journalFolder ?? config.journalFolder ?? 'Journal'),
        { year, month, day },
        nowIso(),
        template
      )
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
  captureRecovery(snapshot: RecoverySnapshot, options: { revision?: number } = {}): Promise<void> {
    return this.recoveryCoordinator.capture(snapshot, options);
  }

  async listRecovery(): Promise<RecoverySnapshotDto[]> {
    return (await this.recoveryCoordinator.listValid()).map((s) => ({ ...s }));
  }

  discardRecovery(notebookRoot: string, relativePath: string): Promise<void> {
    return this.recoveryCoordinator.discard(notebookRoot, relativePath);
  }
  async collectTasks(ws: ActiveWorkspace): Promise<PendingTasksDto> {
    return collectWorkspacePendingTasks(
      ws,
      this.effectiveFor(ws).plugins.active.has('github-markdown')
    );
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
        workspaceKind: ws.kind,
        query,
        generation,
        ignoredFolders: ws.ignoredFolders.map(String),
        ...(ws.index ? { index: ws.index } : {})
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
