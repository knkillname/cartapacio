# Proposal

## Why

Renaming a page in a large notebook takes about 6 seconds on the user's 1,605-file / 390-note notebook, causing GNOME to show "Cartapacio no responde". Profiling showed `rewriteLinks` spends ~5.96 s parsing every note body as full GitHub Markdown (including a 6.2 MB chat note with zero inline links), and `reconcileNotebook` spends ~1.3 s rereading, hashing, and normalizing every unchanged note after the mutation.

## What Changes

- Add a cheap prefilter before Markdown parsing in link rewrite: skip notes without inline `](` syntax and notes that do not contain the old filename stem (raw or URL-encoded), preserving exact rewrite semantics for referencing notes.
- Reuse stat-identical entries from the previous disposable index during reconcile instead of reading, hashing, and normalizing all unchanged note bodies; changed or renamed entries are reread and reindexed.
- Cache marker-validity metadata per open workspace keyed by path/size/mtime, reuse it in mutation link rewrites and refresh reconcile, and keep cache metadata only in memory/outside notebooks.
- Add profiling/regression coverage for large unrelated notes and incremental reconcile; keep existing rename/move/resource behavior and OpenSpec contracts unchanged except the new performance scenarios.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-performance`: add responsive page-mutation link rewrite and incremental reconcile reuse requirements/scenarios.

## Impact

- Core: `src/core/links/rewrite.ts`, `src/core/notebook/reconcile.ts`.
- Electron host: workspace scan metadata cache and page/resource mutation refresh plumbing (`src/electron/main/notebook/scan-cache.ts`, `service.ts`, `workspace.ts`, `page-mutations.ts`, `resources.ts`).
- Tests/docs: link rewrite and reconcile regression tests, optional large-notebook timing measurement; no notebook storage or archive format changes.
