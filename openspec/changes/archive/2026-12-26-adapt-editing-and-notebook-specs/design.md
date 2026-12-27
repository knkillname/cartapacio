# Design

## Context

The core workload is concurrent reading/scanning of many local files and reliable local writing. Node `worker_threads` is not a security sandbox; all workers run trusted first-party code only. The renderer cannot access filesystem or OS APIs.

## Decisions

- Core use cases operate through `StorageAdapter`, `FileWatcher`, `JobRunner`, `Opener`, and `Protocol`-independent models. Electron uses Node storage (Linux XDG preserved; macOS `app.getPath` roots), utilityProcess for long-lived indexer/search/scan work, and worker_threads for short jobs.
- A versioned `conflict`/`baseline` structure (`sha256`, size, mtime, exists) gates overwrites. Watcher events debounce and reconcile; conflicts are only presented on explicit save.
- Persistent index snapshots live under the app cache root outside notebooks; they are disposable, versioned, atomically flushed, and rebuilt on corruption or mismatch.
- Jobs carry `requestId` and cancellation; renderer drops stale batches. Responses/batches never carry full notebook bodies except open/save.
- External URLs allow only `http:`, `https:`, `mailto:`; `openPath` accepts validated regular non-symlink assets and blocks launchers/executables. Custom asset protocol validates canonical containment and exposes supported images only.
- Renderer Read pipeline memoizes blocks, parses in a Web Worker, lazy-renders MathJax/Mermaid with strict Mermaid security, and uses strict CSP.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Vue Pinia
    participant IPC as IPC router
    participant Job as utilityProcess job runner
    participant Index as App cache index
    participant FS as Node storage
    UI->>IPC: search.start(requestId, query)
    IPC->>Job: run(requestId)
    Job->>Index: load warm snapshot
    Job->>FS: stat changed files / read bodies
    Job-->>IPC: compact result batches
    IPC-->>UI: event(requestId, batch)
    UI->>IPC: search.cancel(requestId)
    IPC->>Job: abort; discard stale
    UI->>IPC: pages.save(requestId, baseline, bytes)
    IPC->>FS: verify baseline + atomic temp/rename
    FS-->>UI: new baseline hash/stat
```

The sequence keeps the UI responsive, serializes writes through one workspace mutex, and separates trusted compute from security boundaries (SOLID/DRY/KISS).

## Risks

- Index staleness: reconcile on watcher overflow/startup; index never authoritative.
- Serialization cost: compact batches, state retained in job process, buffers transferred only when required.
- Watcher echo storms: own-write suppression and debounce; tests cover concurrent edits.
