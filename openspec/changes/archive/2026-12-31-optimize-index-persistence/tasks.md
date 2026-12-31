# Tasks

- [x] 1.1 Replace JSON-based entry equality in `reconcileIndex` with reference/scalar comparisons and stable revision accounting; preserve reuse/update counts and invalidation semantics.
- [x] 1.2 Add dirty-revision cache persistence that skips no-op writes, debounces/offloads serialization+fsync, keeps atomic cache replacement, and handles failures safely outside notebooks.
- [x] 1.3 Optimize `normalizeText` preserving exact output, add parity tests for Unicode/accent/case inputs, and benchmark warm reconcile/cache save on Don Quijote.
- [x] 2.1 Update `docs/development/platform-spikes.md` or relevant development docs with index persistence/normalization design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor equality/revision/writer seams for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
