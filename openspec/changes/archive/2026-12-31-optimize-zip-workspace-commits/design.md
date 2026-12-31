# Design

## Context

`ZipStorageAdapter.commit()` reads the archive bytes at start and again before rename, encodes a new ZIP containing every entry, writes/fsyncs synchronously, and returns only after the full archive is durable. Unchanged entries are reconstructed each time.

## Goals / Non-Goals

**Goals:**
- Raw compressed bytes reuse for unchanged entries; one authoritative external-change verification.
- Off-main-thread/async rebuild/write/fsync preserving transaction atomicity.
- Full compatibility with Zip64, UTF-8, unknown entries, locks, and existing adapter contract.

**Non-Goals:**
- No change to ZIP notebook layout, conflict semantics, or custom archive format.
- No in-place append that would violate independent atomic replacement/lock requirements.

## Decisions

Retain raw record payloads/slices in `ZipEntryRecord` cache; encode only staged entries, splice/copy unchanged raw entries during archive serialization, and validate fingerprint once immediately before atomic rename while holding the lock token. Submit rebuild+write+fsync as a worker transaction with cancellation/rollback hooks; main process keeps staged state/mutation transaction and only publishes new fingerprint after confirmed commit.

```mermaid
sequenceDiagram
  participant Service
  participant Adapter as ZipStorageAdapter
  participant Worker as Archive Worker
  Service->>Adapter: begin transaction + stage changes
  Adapter->>Adapter: collect changed raw records
  Adapter->>Worker: rebuild (copy unchanged raw) + fsync temp
  Worker-->>Adapter: temp archive ready
  Adapter->>Adapter: verify fingerprint + lock token
  Adapter->>Adapter: atomic rename + publish fingerprint
  Adapter-->>Service: committed
```

```mermaid
classDiagram
  class ZipStorageAdapter {
    +runTransaction(fn)
    -commit()
    -verifyLock()
  }
  class RawEntryCache {
    +record(rel)
    +replaceChanged(staged)
  }
  class ArchiveWorker {
    +buildArchive(records)
    +fsyncAndRename()
  }
  ZipStorageAdapter --> RawEntryCache
  ZipStorageAdapter --> ArchiveWorker
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `RawEntryCache` retains unchanged raw compressed records, `ArchivePlan` selects staged changes/directories, `ArchiveWorker` serializes/compresses/fsyncs a temp archive, and `ZipStorageAdapter` owns transaction state, lock/fingerprint validation, and the final atomic rename. The worker never mutates the live archive or publishes fingerprints.
- **Open/Closed (OCP):** archive serialization accepts a plan of raw unchanged records plus encoded staged entries; Zip64/UTF-8/comments handling stays in the codec, while adapter transaction logic stays independent of encoding details.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** `StorageAdapter` and its atomic transaction contract are unchanged. The worker port exposes only `buildTempArchive(plan)` and cleanup; tests can use a synchronous executor.
- **Dependency Inversion (DIP):** core ZIP codec and plan builder work on bytes/records; Electron supplies worker and fsync adapters. Main process retains authority for lock token/fingerprint verification immediately before rename.
- **KISS:** keep the standard ZIP format and one full temp archive replacement; avoid an in-place journal/append format. Only keep raw compressed entry bytes needed to avoid recompression; validate fingerprint once at the decisive point rather than adding duplicated checks.
- **DRY:** both page/link and resource mutations share one `commit`/plan builder path; preserve one lock heartbeat/verification and one rollback helper instead of duplicating in worker and adapter.
- **Design adjustment:** made the correctness-critical lock/fingerprint check explicitly main-process-owned immediately before rename; comments are preserved only where the existing codec represents them, not promised beyond its format contract.

## Benchmark evidence

Don Quijote ZIP workspace (`npm run bench:don-quijote:compare -- HEAD`, baseline `485e178`, 328 KB compressed archive containing the 8.9 MB manuscript): renaming the large manuscript entry in the ZIP dropped from 145.68 ms → 4.71 ms (30.93×) by cloning its raw compressed record with the new name and avoiding extract/re-deflate, validating the current fingerprint once before rename, and streaming the temp archive with async writes/fsync. Compressed bytes, CRC, method, attributes, comments/extra fields, lock/fingerprint conflicts, and rollback semantics remain verified by the archive tests.
