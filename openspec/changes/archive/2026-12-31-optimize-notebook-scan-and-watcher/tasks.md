# Tasks

- [x] 1.1 Replace linear directory-content lookup with per-directory maps and eliminate redundant subtree sorting in `scanNotebook`, preserving deterministic order and cancellation/exclusion behavior.
- [x] 1.2 Consolidate watcher discovery into one traversal and prefer recursive platform watching with per-directory fallback, preserving debounce, suppression, overflow/error recovery, and event batches.
- [x] 1.3 Add correctness tests for large/flat/nested trees, cancellation, ignored/symlink/malformed entries, watcher setup/error/overflow/suppression, and benchmark startup/scan timings on Don Quijote.
- [x] 2.1 Update relevant development documentation with scan/watcher architecture and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor scan/watcher traversal helpers for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
