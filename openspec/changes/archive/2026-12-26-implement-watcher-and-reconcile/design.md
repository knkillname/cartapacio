# Design

## Context

Watcher events are hints, not truth: reconcile always reads through StorageAdapter and updates the disposable cache snapshot. Dirty editor content is preserved by UI state; host only emits refreshed snapshot/index events. Windows/macOS/Linux all use Node fs watch; browser/Android adapters later provide polling/manual fallback.

## Decisions

- `NodeFileWatcher` watches each workspace root recursively using `fs.watch({recursive:true})`; if unavailable, recursively watches each directory and attaches watchers to new directories. Events filter hidden path segments and hidden temp files (`.name.tmp-...`), dedupe by relative path, and flush a batch after debounce (default 350 ms). `suppress(relPath, ms)` ignores matching events after own atomic writes. `watch` emits an overflow event handled by reconcile full scan; errors are swallowed/reported via optional callback.
- Event classification uses a known-file set initialized at watch start; exists + unknown -> created; exists + known -> changed; missing -> deleted. Renames appear as deleted+created (reconcile handles both).
- `reconcileNotebook(storage, workspaceKey, ignoredFolders, previousIndex, now, cache?)` scans pages, loads marker-valid documents, stats/hashes content files, builds IndexedPage entries, and calls `reconcileIndex` to preserve unchanged entries and report reuse/update counts. Returns pages, snapshot, changed/dirty index stats.
- Host integration (OS-20/Phase 3) runs reconcile in job runner and forwards snapshot/deltas to renderer; watcher itself never opens dialogs or writes notebook files.

## Diagram

```mermaid
classDiagram
    class FileWatcher {
      <<interface>>
      +watch(workspace, onChange)
    }
    class NodeFileWatcher {
      +registerWorkspace()
      +suppress()
      +watch()
    }
    class Reconciler {
      +reconcileNotebook()
    }
    class IndexSnapshot {
      +pages
    }
    FileWatcher <|.. NodeFileWatcher
    NodeFileWatcher --> Reconciler : debounced batch
    Reconciler --> IndexSnapshot : reconcileIndex()
```

Event transport, reconciliation, and cache update are separate stages, keeping filesystem timing concerns out of pure scanning/index code (SRP/DIP/KISS).

## Risks

- fs.watch is platform-inconsistent for renames/overflow; known-file classification and full reconcile fallback cover gaps.
- Recursive watcher may miss events on network filesystems; manual refresh/full scan remains available.
