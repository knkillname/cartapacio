# Design

## Context

`reconcileIndex` uses `JSON.stringify(before) === JSON.stringify(entry)`, which allocates/serializes every `normalizedText` body on every refresh (7.8–14 MB in benchmarks). `saveIndexSnapshot` writes the complete JSON snapshot with synchronous fsync in `refreshWorkspace`. `normalizeText` iterates character-by-character with branching.

## Goals / Non-Goals

**Goals:**
- O(1) equality for reused references and O(field count) comparison for copies.
- Skip cache writes on no-op reconciles; background/debounced atomic writes on changes.
- Preserve exact normalize output and index schema/version behavior.

**Non-Goals:**
- No change to index schema semantics, search result behavior, or notebook files.
- No new dependency for cache storage.

## Decisions

Compare entries with `before === entry` first, then compare scalar fields (`basePath`, `contentPath`, `pending`, `title`, `size`, `mtimeMs`, `contentHash`) and normalized text directly, never via `JSON.stringify`. `refreshWorkspace` schedules cache persistence only when the previous snapshot is absent, entries changed, or the page count changed; `IndexCacheWriter` debounces and coalesces latest-wins writes and runs `index-cache` jobs off the interaction path. Optimize `normalizeText` with a native lowercase fast path for ASCII and a precomputed folding table that produces identical code units for non-ASCII input.

```mermaid
sequenceDiagram
  participant Service
  participant Reconcile
  participant Cache as Index Cache Writer
  Service->>Reconcile: reconcile(previous, options)
  Reconcile->>Reconcile: compare identity/scalars
  alt index unchanged
    Reconcile-->>Service: snapshot (skip write)
  else changed
    Reconcile-->>Service: snapshot + dirty revision
    Service->>Cache: debounced/worker atomic save
    Cache-->>Service: cache updated off interaction path
  end
```

```mermaid
classDiagram
  class IndexReconciler {
    +reconcileIndex(previous, fresh)
    -sameEntry(before, entry)
  }
  class IndexCacheWriter {
    +schedule(snapshot)
    +flush()
  }
  class NormalizeText {
    +normalizeText(input)
  }
  IndexReconciler --> IndexCacheWriter : dirty revision only
  IndexReconciler --> NormalizeText : changed bodies only
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `reconcileIndex` decides reuse/update counts, `IndexCacheWriter` owns debounced/atomic persistence, and `normalizeText` owns folding. The initial draft considered hashing normalized bodies during equality checks, which would redo O(body bytes); the adjusted design compares references/scalars and stored `contentHash` only, never recomputes body hashes in equality.
- **Open/Closed (OCP):** the cache writer is injected behind a minimal persist/flush interface so synchronous, debounced, or worker implementations can vary without changing reconcile or NotebookService logic.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** the writer exposes only `schedule(snapshot)`/`flush()`; tests can inject a no-op writer and callers never see worker internals. Storage ports remain unchanged.
- **Dependency Inversion (DIP):** core reconcile depends on `IndexSnapshot`/entry data, not Electron cache directories; the host wires the app-cache storage/worker adapter.
- **KISS:** use one monotonic revision + single pending latest snapshot for coalescing; skip writes on no-op refresh; keep JSON snapshot format/schema version unchanged. No custom binary format or per-page files are introduced.
- **DRY:** reuse one equality helper for reused references and copied entries; normalization tables are shared across search/location/reconcile paths rather than adding a second folding implementation.
- **Design adjustment:** removed normalized-text hashing from equality; cache persistence is coalesced latest-wins and skipped when no entry or page-count change occurred.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `c05997d`): warm reconcile 166.1 ms → 50.8 ms (3.27×), cold reconcile 1821.0 ms → 1140.7 ms (1.60×), large-body `normalizeText` 911.9 ms → 601.5 ms (1.52×). Direct cache save stayed ~86–95 ms and now runs in the debounced `index-cache` job instead of blocking `refreshWorkspace`.
