/** Factory for one active workspace loaded from a canonical root. */

import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import { loadIndexSnapshot } from '../../../core/search/index-cache.js';
import { createIndexedPage, normalizeText } from '../../../core/search/index.js';
import { WorkspaceIndex, pageDisplayTitle, scanNotebook } from '../../../core/notebook/index.js';
import { collectPendingTasks } from '../../../core/tasks/index.js';
import type { PendingTasksDto, SavePageResult } from '../../../core/model/app.js';
import type { PageNode, WorkspaceId } from '../../../core/model/types.js';
import type { WorkspaceRecord } from '../ipc/router.js';
import type { StorageAdapter } from '../../../core/ports/storage.js';
import type { NodeStorageAdapter } from '../adapters/node-storage.js';
import type { TrashStore } from '../adapters/trash-store.js';
import { loadWorkspaceConfig, workspaceKeyFor } from './presentation.js';
import { createScanMetadataCache } from './scan-cache.js';
import type { ActiveWorkspace } from './service.js';
import type { WorkspaceKind } from './workspace-storage.js';

/** Build and scan-prepare a fresh active workspace record without mutating GUI state. */
export async function createActiveWorkspace(
  record: WorkspaceRecord,
  root: string,
  storage: StorageAdapter,
  cacheStorage: NodeStorageAdapter,
  trashStore: TrashStore,
  kind: WorkspaceKind,
  closeWorkspace: () => void
): Promise<ActiveWorkspace> {
  const { raw, configLoad, diagnostics } = await loadWorkspaceConfig(storage);
  const workspaceKey = workspaceKeyFor(root);
  const index: IndexSnapshot | null = await loadIndexSnapshot(cacheStorage, workspaceKey);
  return {
    record,
    storage,
    root,
    kind,
    closeWorkspace,
    workspaceKey,
    rawConfig: raw,
    configLoad,
    diagnostics,
    ignoredFolders: configLoad.config.ignoredFolders,
    pages: [],
    titles: new Map(),
    index,
    scanCache: createScanMetadataCache(),
    workspaceIndex: new WorkspaceIndex(),
    generation: 0,
    suppressUntil: 0,
    stopWatcher: null,
    trashStore
  };
}

/** Apply saved-page state to archive tracking and the disposable search index. */
export function applySavedPageState(
  ws: ActiveWorkspace,
  saved: Extract<SavePageResult, { status: 'saved' }>
): void {
  ws.archiveExternallyChanged = false;
  if (!ws.index || ws.index.workspaceKey !== ws.workspaceKey) return;
  const entry = createIndexedPage({
    basePath: saved.basePath,
    contentPath: saved.contentPath,
    pending: false,
    title: pageDisplayTitle(saved.basePath),
    stat: {
      kind: 'file',
      size: saved.baseline.size,
      mtimeMs: saved.baseline.mtimeMs
    },
    contentHash: saved.baseline.hash,
    normalizedText: normalizeText(saved.body)
  });
  const pages = ws.index.pages.some((page) => page.basePath === entry.basePath)
    ? ws.index.pages.map((page) => (page.basePath === entry.basePath ? entry : page))
    : [...ws.index.pages, entry];
  ws.index = { ...ws.index, generatedAt: Date.now(), pages };
}

/** Collect pending tasks through the stat-invalidated workspace task cache. */
export async function collectWorkspacePendingTasks(
  ws: ActiveWorkspace,
  githubMarkdown: boolean
): Promise<PendingTasksDto> {
  const pages = await scanNotebook(ws.storage, ws.ignoredFolders);
  await syncWorkspaceIndex(ws, pages, githubMarkdown);
  const result = await collectPendingTasks(ws.storage, pages, {
    workspaceIndex: ws.workspaceIndex
  });
  return {
    tasks: result.tasks.map((task) => ({
      noteRelativePath: task.noteRelativePath,
      noteTitle: task.noteTitle,
      text: task.text,
      markerStart: task.markerStart,
      markerEnd: task.markerEnd
    })),
    skippedNotes: result.skippedNotes.map(String)
  };
}

/** Refresh one workspace's disposable link/tag index after a scan/reconcile. */
export function syncWorkspaceIndex(
  ws: ActiveWorkspace,
  pages: readonly PageNode[],
  githubMarkdown: boolean
): Promise<number> {
  return ws.workspaceIndex.update(ws.storage, pages, ws.ignoredFolders, { githubMarkdown });
}

export type { WorkspaceId };
