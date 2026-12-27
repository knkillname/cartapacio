# Tasks

## 1. Search, index, and job contracts

- [x] 1.1 Implement `src/core/search/search.ts` tolerant matching/ranking/snippets/batches/cancellation over scanned pages; add ranking/accent/typo/multi-token/pending/cancel tests.
- [x] 1.2 Implement versioned disposable index snapshot parsing/serialization/reuse/reconcile helpers and job requestId/cancel registry; add tests including warm-start/corrupt index and 1,000-page stress timing.

## 2. Documentation update

- [x] 2.1 Record search/index/job core implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Consolidate search ranking/index validation helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
