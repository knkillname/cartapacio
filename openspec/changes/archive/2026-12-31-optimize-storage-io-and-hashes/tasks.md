# Tasks

- [x] 1.1 Add a bounded stat-keyed hash cache to the node storage adapter, wire and test baseline/checkExpected reuse, fast stat mismatch handling, own-write updates, watcher invalidation, and storage-contract parity.
- [x] 1.2 Implement off-main-thread/async large hashing and atomic write/fsync coordination with worker fallback, preserving permissions, rollback, transaction, and watcher suppression semantics.
- [x] 1.3 Add large-note save/hash benchmark scenarios and before/after evidence on Don Quijote while keeping all existing storage durability tests green.
- [x] 2.1 Update `docs/development/platform-spikes.md` or relevant development docs with storage hash/I-O design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor hash-cache/worker boundaries for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
