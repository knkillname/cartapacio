# Design

## Context

`NodeStorageAdapter` uses `readFileSync`/`writeFileSync`/`fsyncSync` in the renderer-invoked main process. `baseline()` reads and hashes the entire file; `write()` calls `checkExpected()` which reads/hashes it again before writing. Large notes amplify latency and main-thread blocking.

## Goals / Non-Goals

**Goals:**
- Stat-keyed hash cache with deterministic invalidation and own-write updates.
- Fast stat mismatch detection before hashing where semantics allow.
- Off-main-thread/async heavy I/O while preserving storage contract and fsync durability.

**Non-Goals:**
- No weakening of conflict detection, symlink/case containment, permission preservation, or atomic rename semantics.
- No change to note format or IPC payloads.

## Decisions

Add a bounded `HashCache` (`Map<RelPath, {size,mtimeMs,ino,hash,generation}>`) owned by each adapter; `checkExpected` first compares current stat to expected metadata and only hashes when needed/cached. Schedule large writes/hash+fsync in a utility worker while the main process coordinates mutation transactions and watcher suppression; keep small-file fast path synchronous if measured cheaper, behind the same adapter contract.

```mermaid
flowchart LR
  A[baseline/checkExpected] --> B{stat identity in hash cache?}
  B -->|hit| C[Reuse cached hash]
  B -->|miss/changed| D{stat metadata differs from expected?}
  D -->|yes| E[Classify conflict/fast path]
  D -->|no| F[Hash file off-main thread]
  F --> G[Store cache entry]
  G --> H[Atomic write worker]
  C --> H
  H --> I[Update cache with new stat/hash]
```

```mermaid
classDiagram
  class NodeStorageAdapter {
    +baseline(rel)
    +writeAtomic(rel, bytes, opts)
  }
  class HashCache {
    +get(rel, stat)
    +set(rel, stat, hash)
    +invalidate(rel)
  }
  class StorageWorker {
    +hashAndWrite(rel, bytes, expected)
  }
  NodeStorageAdapter --> HashCache
  NodeStorageAdapter --> StorageWorker
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `HashCache` owns stat-keyed content hashes, `StorageWriteExecutor` owns worker/async hashing and atomic write/fsync, and `NodeStorageAdapter` retains path validation, collision checks, conflict classification, and durability orchestration.
- **Open/Closed (OCP):** the executor is injected behind an interface; synchronous test adapter and worker-backed desktop adapter use the same storage contract. New cache policies do not require changing note save operations.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** `StorageAdapter` remains unchanged; the cache/executor are internal collaborators, not widened into every caller. The executor only exposes hash/write/rename operations required by the adapter.
- **Dependency Inversion (DIP):** core storage consumers continue to depend on the port; Node-specific fs/worker details stay in the adapter layer.
- **KISS:** stat mismatch invalidates/recomputes the hash but does not reject a file solely because mtime changed when content hash/size still match; this preserves existing conflict semantics. Use a bounded per-adapter map, updated after successful writes, rather than a global cache daemon.
- **DRY:** one hash/stat helper serves `baseline`, `checkExpected`, and post-write updates; preserve one path validation/symlink implementation rather than duplicating checks in the worker.
- **Design adjustment:** clarified that stat metadata is a cache/fast-path signal, not a replacement for content-hash conflict semantics; worker execution is behind an injected executor with explicit close/error propagation.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `b35b753`) on the 8.9 MB manuscript note: warm `baseline` 11.86 ms → 0.07 ms (169.43×), warm `hash` 13.77 ms → 0.03 ms (459×), and large `writeAtomic` save 15.02 ms → 9.03 ms (1.66×), with identical 64-hex SHA-256 digests. Cold first baseline measured 6.26 ms → 38.45 ms because the lazy hash worker starts on first large hash; subsequent calls are cached or reuse the worker. Small-file writes/reads stay on the synchronous fast path so rename/search/task benchmarks remain within noise.
