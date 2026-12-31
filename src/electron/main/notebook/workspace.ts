/** Factory for one active workspace loaded from a canonical root. */

import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import { loadIndexSnapshot } from '../../../core/search/index-cache.js';
import { WorkspaceIndex } from '../../../core/notebook/index.js';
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

/** Refresh one workspace's disposable link/tag index after a scan/reconcile. */
export function syncWorkspaceIndex(
  ws: ActiveWorkspace,
  pages: readonly PageNode[],
  githubMarkdown: boolean
): Promise<number> {
  return ws.workspaceIndex.update(ws.storage, pages, ws.ignoredFolders, { githubMarkdown });
}

export type { WorkspaceId };
