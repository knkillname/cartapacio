# Tasks

- [x] 1.1 Add monotonic draft-revision deduplication for recovery snapshots and preserve exact serialize/parse bytes, timestamps, startup banner/list behavior, and save/discard cleanup.
- [x] 1.2 Schedule/offload large snapshot serialization and atomic writes with latest-wins coalescing and stale-write protection; keep fast path for small snapshots.
- [x] 1.3 Add recovery parity/dedup/large-note latency tests and benchmark timings on the Don Quijote manuscript note.
- [x] 2.1 Update relevant development documentation with recovery persistence design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor coordinator/worker boundaries for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
