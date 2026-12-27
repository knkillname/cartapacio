# Tasks

## 1. Watcher and reconcile

- [x] 1.1 Implement `src/core/notebook/reconcile.ts` scanning + index update with metadata reuse and changed stats; add unit tests.
- [x] 1.2 Implement `NodeFileWatcher` with recursive watch/fallback, debounce/coalescing, hidden/temp filtering, known-file classification, suppression, and cleanup; add real temp-dir tests for external create/change/delete, echo suppression, and reconcile refresh.

## 2. Documentation update

- [x] 2.1 Record watcher/reconcile implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify event batching/suppression logic and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
