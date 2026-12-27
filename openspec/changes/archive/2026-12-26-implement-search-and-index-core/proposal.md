# Proposal

## Why

Notebook search must be live, tolerant of case/accent/minor typos, deterministic, streaming, cancellable, and index-free inside notebooks. The persistent app-cache index and correlated job contracts for scan/search/tasks also need a pure core model before host adapters use them.

## What Changes

- Implement pure tolerant search over supplied page records/StorageAdapter: normalization, token matching with bounded approximate word matching, title/body ranking, deterministic ordering, single-line Unicode-safe snippets, incremental batches, and cancellation.
- Implement versioned persistent index snapshot schema, validation, entry reuse/invalidation by stat/hash, and serialization helpers; index is disposable and outside notebooks.
- Implement requestId job registry/cancellation contract helpers for background search/scan/tasks jobs.
- Add search, index, job, Unicode/accent, pending-page, and 1,000-page pure stress tests.

No spec-level behavior changes.
