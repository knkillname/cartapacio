# Proposal

## Why

ZipStorageAdapter reads the whole archive twice per commit, rebuilds/recompresses entries, and writes/fsyncs the entire ZIP synchronously on the main process; large archives block mutation responses and repeat work for unchanged entries.

## What Changes

- Preserve raw compressed entry bytes/metadata in memory and copy unchanged entries directly into rebuilt archives instead of recompressing them.
- Avoid duplicate full-archive validation reads while retaining external-change conflict detection, writer lock verification, Zip64/UTF-8 support, and atomic replacement.
- Offload archive rebuild/fsync to a worker or asynchronous path while maintaining one grouped atomic mutation transaction and watcher suppression.
- Keep unknown entries, comments/attributes where representable, Trash namespace, and failure rollback behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-archive`: add incremental raw-entry commit preparation and non-blocking atomic archive write requirements.

## Impact

- Host adapter: `src/electron/main/adapters/zip-storage.ts`, `zip-codec.ts`, archive mutation transaction/worker integration.
- Tests/benchmarks: ZIP byte/format compatibility, unknown entries/comments/Zip64, lock/external conflict/rollback, and large archive mutation timings on Don Quijote ZIP benchmark.
