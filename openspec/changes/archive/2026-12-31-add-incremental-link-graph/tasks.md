# Tasks

- [x] 1.1 Define and implement a disposable `WorkspaceIndex` coordinator with separate `LinkGraph` and `TagIndex` structures, generation-safe updates, reverse backlinks, outgoing edges, and tag membership; keep them outside notebook storage.
- [x] 1.2 Populate/update the graph from reconcile, save, rename, move, delete, and watcher invalidation, and use it for `computePageInformation` and link rewrite candidate selection with memoized link/symlink classification.
- [x] 1.3 Add correctness and benchmark tests covering backlinks, see-also, related tags, malformed/ignored/symlink exclusions, rename/move/external invalidation, and before/after timings on the Don Quijote benchmark notebook.
- [x] 2.1 Update `docs/development/platform-spikes.md` or relevant development notes to record the link-graph architecture and benchmark evidence (or explicitly record no user-guide page change required).
- [x] 2.2 Refactor graph construction/update helpers for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
