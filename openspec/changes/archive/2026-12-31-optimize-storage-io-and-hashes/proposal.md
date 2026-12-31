# Proposal

## Why

NodeStorageAdapter uses synchronous filesystem APIs on the Electron main thread and rereads/rehashes the complete file in baseline and conflict checks on every save; saving a multi-megabyte note can block the event loop.

## What Changes

- Cache file content hashes by path plus `size`, `mtimeMs`, and inode identity; reuse cached hashes in `baseline()`/`checkExpected()` when unchanged and update after successful own writes.
- Use stat fast paths before hashing to reject/classify conflicts and avoid duplicate full-file reads on ordinary saves.
- Move heavy hashing, serialization, and fsync/write work off the main thread using async I/O or utility/worker processes where safe, keeping atomic replacement and permission preservation.
- Invalidate caches on watcher/external changes and keep storage contracts and baseline conflict semantics unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-performance`: add stat-keyed hash reuse and non-blocking storage write/hash requirements.

## Impact

- Host adapter: `src/electron/main/adapters/node-storage.ts`, storage transaction/worker integration.
- Core contract: no port change unless async scheduling requires adapter lifecycle hooks; preserve all storage contract tests.
- Tests/benchmarks: hash cache hit/miss/invalidation, conflict/replacement/permission durability, large-note save timings on Don Quijote.
