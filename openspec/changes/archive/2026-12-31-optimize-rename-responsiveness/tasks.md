# Tasks

- [x] 1.1 Add fast inline-link/old-leaf prefilter to `rewriteMatching` in `src/core/links/rewrite.ts` and pass optional scan options through `rewriteLinks`/`rewriteAssetLinks` while preserving exact rewrite output.
- [x] 1.2 Make `reconcileNotebook` reuse previous index entries for stat-identical unchanged content pages, rereading/hashing/normalizing only changed, renamed, new, or pending pages through a shared page-indexing helper.
- [x] 1.3 Add an in-memory per-workspace `ScanMetadataCache` (`src/electron/main/notebook/scan-cache.ts`), wire it through `ActiveWorkspace`, reconcile, page mutations, and resource rename.
- [x] 1.4 Add regression tests for large unrelated notes skipped by link prefilter, incremental reconcile reuse of unchanged stat entries, cache invalidation, and responsive rename behavior/timing.
- [x] 2.1 Run `scripts/verify/verify.sh`, `openspec validate --all --strict`, E2E and scenario coverage checks; update docs/spec parity if needed.
- [x] 2.2 Record the Don Quijote mutation benchmark evidence and the link-rewrite/reconcile optimization in `docs/development/verification.md` with refreshed front matter timestamp.
- [x] 2.3 Refactor the rewrite prefilter, index reuse, and scan-cache wiring for DRY/SOLID/KISS consistency without changing specified behavior, then rerun strict checks and archive the change.
