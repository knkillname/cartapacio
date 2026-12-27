# Design

## Context

Workers/utility processes are trusted compute, not plugin sandboxes. Search/reconcile retain processing inside the worker and emit compact batches to main; renderer drops stale requestIds. Index snapshots live under app cache and are disposable.

## Decisions

- Index cache file: `index/<encodeURIComponent(workspaceKey)>.json` containing serialized versioned `IndexSnapshot`; save uses atomic write with createParents; load returns null on missing/corrupt/version mismatch; clear removes file.
- `executeJob(request, emitBatch, isCancelled)`:
  - `scan` / `reconcile`: scan + reconcile notebook via NodeStorageAdapter(root), load previous cache if not supplied, save new snapshot to cacheRoot when provided, return `{pages,index,reusedEntries,updatedEntries,pageCount}`.
  - `search`: scan pages, run searchBatches with shouldCancel and emit forwarded `SearchBatch`; return `{count}`.
  - `tasks`: scan pages, collectPendingTasks with shouldCancel, return pending tasks/skipped.
  - Check cancellation between stages; cancelled work throws `Error('cancelled')`.
- `InlineJobRunner` executes in-process asynchronously with per-request cancellation flags. `WorkerThreadJobRunner` spawns a fresh Worker per job (or reusable worker not needed) with workerData request, forwards batch messages, resolves result, rejects error/exit/nonzero, terminate on cancel; a crashed worker affects only that job and later jobs spawn fresh workers. `ElectronJobRunner` uses Electron utilityProcess.fork with same message protocol when running under Electron and `mode` permits, else WorkerThreadJobRunner.
- Worker entry handles both Node worker_threads (`parentPort`, `workerData`) and Electron utilityProcess (`process.parentPort` + run message). Build outputs `out/main/index.js` and `out/main/worker.js` via electron-vite multi-entry.

## Diagram

```mermaid
classDiagram
    class JobRunner {
      <<interface>>
      +run(request, opts)
      +cancel(requestId)
    }
    class InlineJobRunner
    class WorkerThreadJobRunner
    class ElectronJobRunner
    class JobCore {
      +executeJob(request, emitBatch, isCancelled)
    }
    class IndexCache {
      +loadIndexSnapshot()
      +saveIndexSnapshot()
    }
    JobRunner <|.. InlineJobRunner
    JobRunner <|.. WorkerThreadJobRunner
    WorkerThreadJobRunner --> JobCore : worker entry
    ElectronJobRunner --> WorkerThreadJobRunner : fallback
    JobCore --> IndexCache
```

Workers communicate only through requestId-tagged messages and compact results/batches, isolating crashes and serialization boundaries (SRP/DIP/KISS).

## Risks

- UtilityProcess API differs slightly between Electron versions; validated by build and type checking; worker_threads fallback always available.
- Index cache duplicates normalized note text outside notebooks; it is disposable, clearable, and excluded from notebook writes.
