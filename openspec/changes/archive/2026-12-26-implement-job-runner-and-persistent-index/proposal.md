# Proposal

## Why

Scans, reconcile, search, and task aggregation must run off the UI path with requestId correlation, cancellation, compact batch streaming, crash containment, and persistent warm-start index cache outside notebooks. Electron should use utilityProcess when available with worker_threads fallback; tests need deterministic inline/worker paths.

## What Changes

- Add pure index-cache load/save/clear helpers using an app-cache StorageAdapter with versioned snapshot files.
- Implement job core for scan/reconcile/search/tasks through StorageAdapter with cancellation checks, incremental batches, and index snapshot persistence.
- Implement InlineJobRunner and WorkerThreadJobRunner (crash/restart containment, cancel/terminate, batch forwarding), plus Electron utilityProcess-capable runner; add worker entry and multi-entry electron-vite build.
- Add tests for index cache round-trip/corruption, job core scan/reconcile/search/tasks/cancel, worker crash/restart recovery, and serialization/timing log.

No spec-level behavior changes.
