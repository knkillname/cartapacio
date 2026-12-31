# Design

## Context

`captureRecoverySnapshot` sends `{title, body}` through IPC after a 350 ms debounce, and `RecoveryStore.capture` serializes and atomically writes the entire snapshot (including multi-megabyte bodies) in main. Repeated typing pauses can resend/write the same content.

## Goals / Non-Goals

**Goals:**
- Deduplicate unchanged snapshots via content hash/revision.
- Offload large serialization/write and keep debounce latest-wins.
- Preserve exact snapshot format, startup parsing, restore/discard, and no-notebook-write guarantees.

**Non-Goals:**
- No change to recovery snapshot file format/version or notebook storage.
- No discard of unsaved content or change to explicit save conflict behavior.

## Decisions

Track last captured content hash per active page in renderer or host; skip capture when unchanged. For large bodies schedule snapshot encoding/write in a utility worker with latest-wins coalescing and atomic temp+rename; smaller snapshots keep fast path. Restore/discard/save paths await or invalidate pending writes by revision so stale snapshots cannot overwrite newer state.

```mermaid
sequenceDiagram
  participant User
  participant Store as notebook store
  participant Worker as Recovery Worker
  participant Disk as State Recovery Store
  User->>Store: edit title/body
  Store->>Store: debounce + hash check
  alt unchanged
    Store-->>User: skip capture
  else changed
    Store->>Worker: capture {revision,title,body}
    Worker->>Disk: atomic write snapshot
    Note over Store,Disk: latest revision wins; save/discard clears
  end
```

```mermaid
classDiagram
  class RecoveryCoordinator {
    +scheduleCapture(snapshot)
    +flushLatest()
    +discard(path)
  }
  class RecoveryWorker {
    +serializeAndWrite(snapshot)
  }
  class RecoveryStore {
    +capture(snapshot)
    +discard(root,path)
  }
  RecoveryCoordinator --> RecoveryWorker
  RecoveryWorker --> RecoveryStore
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** renderer/store tracks draft revision and debounce scheduling; `RecoveryCoordinator` coalesces captures; `RecoveryWorker` serializes/atomically writes snapshots; `RecoveryStore` owns state-directory paths/parse/discard. UI does not own filesystem recovery layout.
- **Open/Closed (OCP):** snapshot format/serializer stays in core; worker/executor is injected so small synchronous and large worker paths share the same coordinator behavior.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** recovery store contract (`capture`/`list`/`discard`) remains unchanged; coordinator only needs `write`/`discard` and revision metadata.
- **Dependency Inversion (DIP):** core snapshot codec depends only on bytes/strings; Electron app-state store and worker are adapters.
- **KISS:** deduplicate by an incrementing draft revision rather than computing full-body hashes on every pause; coalesce to latest revision and preserve one snapshot format. Use a longer debounce/checkpoint path for very large bodies instead of complex incremental snapshot math.
- **DRY:** reuse the existing serializer/parser and RecoveryStore path helpers; only one debounce/capture pipeline exists for small and large drafts.
- **Design adjustment:** replaced content-hash deduplication with a monotonic revision, avoiding an O(body bytes) hash on every edit pause; worker writes are latest-wins and stale revisions are ignored.

## Benchmark evidence

Don Quijote 8.9 MB manuscript note (`npm run bench:don-quijote:compare -- HEAD`, baseline `ea88d68`): large first capture 39.15 ms → 40.43 ms (parity; serialization/write now runs through the `recovery-capture` job for large bodies), while an unchanged repeat capture dropped from 21.21 ms → 0.02 ms (1060.5×) because the coordinator deduplicates by revision/content and writes zero bytes; both keep exactly one valid snapshot.
