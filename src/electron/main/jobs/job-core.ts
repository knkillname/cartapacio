/**
 * Pure-ish Node job core executed inside utilityProcess/worker_threads:
 * scan/reconcile, streaming search, and pending task collection.
 */

import type { IndexSnapshot } from '../../../core/search/snapshot.js';
import type { PageNode } from '../../../core/model/types.js';
import { asRelPath, type RelPath } from '../../../core/model/paths.js';
import type { JobRequest } from '../../../core/ports/jobs.js';
import type { SearchBatch } from '../../../core/search/search.js';
import { SearchIndex, loadIndexedBody, searchBatches } from '../../../core/search/search.js';
import { scanNotebook } from '../../../core/notebook/scan.js';
import { reconcileNotebook } from '../../../core/notebook/reconcile.js';
import { collectPendingTasks } from '../../../core/tasks/index.js';
import { loadIndexSnapshot, saveIndexSnapshot } from '../../../core/search/index-cache.js';
import type { RecoverySnapshot } from '../../../core/storage/recovery.js';
import { NodeStorageAdapter } from '../adapters/node-storage.js';
import { RecoveryStore } from '../adapters/recovery-store.js';
import { openJobStorage, type WorkspaceKind } from '../notebook/workspace-storage.js';

/** Input for scan/reconcile jobs. */
export interface NotebookJobInput {
  root: string;
  workspaceKind?: WorkspaceKind;
  workspaceKey: string;
  cacheRoot?: string;
  ignoredFolders: string[];
  previousIndex?: IndexSnapshot | null;
}

/** Input for search jobs. */
export interface SearchJobInput {
  root: string;
  workspaceKind?: WorkspaceKind;
  query: string;
  generation: number;
  ignoredFolders: string[];
  batchPages?: number;
  index?: IndexSnapshot | null;
}

/** Input for task collection jobs. */
export interface TasksJobInput {
  root: string;
  workspaceKind?: WorkspaceKind;
  ignoredFolders: string[];
}

/** Input for asynchronous disposable index cache persistence jobs. */
export interface IndexCacheJobInput {
  cacheRoot: string;
  workspaceKey: string;
  snapshot: IndexSnapshot;
}

/** Input for off-main-thread large crash-recovery snapshot writes. */
export interface RecoveryCaptureJobInput {
  stateRoot: string;
  snapshot: RecoverySnapshot;
}

/** Reconcile/scan job output carrying pages and refreshed index snapshot. */
export interface NotebookJobResult {
  pages: PageNode[];
  index: IndexSnapshot | null;
  reusedEntries?: number;
  updatedEntries?: number;
  pageCount: number;
}

/** Batch callback used to stream search progress to the parent process. */
export type JobBatchEmitter = (batch: unknown) => void;

function ignoredPaths(values: readonly string[]): RelPath[] {
  return values.map((value) => asRelPath(value));
}

/** Execute one trusted job request, checking cancellation between stages. */
export async function executeJob(
  request: JobRequest<unknown>,
  emitBatch: JobBatchEmitter = () => undefined,
  isCancelled: () => boolean = () => false
): Promise<unknown> {
  if (isCancelled()) throw new Error('cancelled');
  switch (request.kind) {
    case 'scan':
    case 'reconcile': {
      const input = request.input as NotebookJobInput;
      const opened = await openJobStorage(input.workspaceKind ?? 'folder', input.root);
      try {
        const cache = input.cacheRoot
          ? new NodeStorageAdapter(input.cacheRoot, { create: true })
          : null;
        const previous =
          input.previousIndex !== undefined
            ? input.previousIndex
            : cache
              ? await loadIndexSnapshot(cache, input.workspaceKey)
              : null;
        const result = await reconcileNotebook(
          opened.storage,
          input.workspaceKey,
          ignoredPaths(input.ignoredFolders),
          previous,
          Date.now(),
          { shouldCancel: isCancelled }
        );
        if (cache) await saveIndexSnapshot(cache, input.workspaceKey, result.index);
        const output: NotebookJobResult = {
          pages: result.pages,
          index: result.index,
          reusedEntries: result.reusedEntries,
          updatedEntries: result.updatedEntries,
          pageCount: result.pageCount
        };
        return output;
      } finally {
        opened.close();
      }
    }
    case 'search': {
      const input = request.input as SearchJobInput;
      const opened = await openJobStorage(input.workspaceKind ?? 'folder', input.root);
      try {
        let count = 0;
        const searchOptions = {
          generation: input.generation,
          shouldCancel: isCancelled,
          emit: (batch: SearchBatch) => {
            count += batch.results.length;
            emitBatch(batch);
          },
          ...(input.batchPages !== undefined ? { batchPages: input.batchPages } : {})
        };
        if (input.index) {
          await SearchIndex.fromSnapshot(input.index).search(input.query, {
            ...searchOptions,
            getBody: (ref) => loadIndexedBody(opened.storage, ref)
          });
        } else {
          const pages = await scanNotebook(opened.storage, ignoredPaths(input.ignoredFolders), {
            shouldCancel: isCancelled
          });
          await searchBatches(opened.storage, pages, input.query, searchOptions);
        }
        if (isCancelled()) throw new Error('cancelled');
        return { count };
      } finally {
        opened.close();
      }
    }
    case 'index-cache': {
      const input = request.input as IndexCacheJobInput;
      const cache = new NodeStorageAdapter(input.cacheRoot, { create: true });
      await saveIndexSnapshot(cache, input.workspaceKey, input.snapshot);
      return { saved: true };
    }
    case 'recovery-capture': {
      const input = request.input as RecoveryCaptureJobInput;
      const storage = new NodeStorageAdapter(input.stateRoot, { create: true });
      try {
        await new RecoveryStore(storage).capture(input.snapshot);
      } finally {
        await storage.close();
      }
      return { captured: true };
    }
    case 'tasks': {
      const input = request.input as TasksJobInput;
      const opened = await openJobStorage(input.workspaceKind ?? 'folder', input.root);
      try {
        const pages = await scanNotebook(opened.storage, ignoredPaths(input.ignoredFolders), {
          shouldCancel: isCancelled
        });
        return collectPendingTasks(opened.storage, pages, { shouldCancel: isCancelled });
      } finally {
        opened.close();
      }
    }
  }
}
