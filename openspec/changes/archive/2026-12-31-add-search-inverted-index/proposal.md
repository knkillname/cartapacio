# Proposal

## Why

Search currently rereads and normalizes every note body on every query, converts strings into character arrays, and scans full bodies for each token (measured ~1.6 s on the Don Quijote benchmark); the persistent index already stores normalized text but is not used for search.

## What Changes

- Build a disposable per-workspace inverted index from cached normalized page text and titles: token postings, prefix/substring lookup support, and bounded fuzzy candidate vocabulary.
- Reuse the persistent disposable index on warm start and update postings only for changed/renamed/new/deleted pages.
- Preserve existing ranking tiers, token tolerance, snippets, ignored/hidden/exclusion rules, pending-page results, cancellation, and incremental batches.
- Keep search off the main loop and cancel stale generations; never write index files inside notebooks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-search`: add indexed postings and incremental update requirements for live tolerant matching.

## Impact

- Core: search index/tokenizer/posting data structures in `src/core/search/`.
- Host: workspace index lifecycle, job-runner search integration, incremental invalidation.
- Tests/benchmarks: search parity suite, tolerant/fuzzy/ranking tests, smoke >1,000-page coverage, and Don Quijote benchmark query timings.
