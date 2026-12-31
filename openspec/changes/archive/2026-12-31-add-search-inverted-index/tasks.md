# Tasks

- [x] 1.1 Design and implement disposable tokenized search index, postings/vocabulary structures, compact snippet metadata, and incremental page add/update/remove operations built from reconcile's normalized text.
- [x] 1.2 Wire search jobs/queries to use the warm index rather than `loadSearchDocument` full reads; preserve ranking, tolerance, snippets, ignored/hidden/pending exclusions, cancellation, and stale-generation rejection.
- [x] 1.3 Add parity tests against current search semantics (exact, prefix, substring, typos, multi-token, ignored/hidden, pending, cancellation) plus before/after benchmark timings on Don Quijote.
- [x] 2.1 Update `docs/development/platform-spikes.md` or relevant development documentation with the indexed-search design and benchmark evidence (or explicitly record no user-guide change required).
- [x] 2.2 Refactor tokenizer/posting/ranker helpers for DRY/SOLID/KISS consistency, then rerun strict verification and benchmarks.
