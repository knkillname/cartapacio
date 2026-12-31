# Proposal

## Why

Directory scanning uses linear `findIndex` lookups inside every directory and redundant subtree sorts, while the watcher performs two recursive walks and creates one OS watcher per directory; large notebook trees pay avoidable CPU and watcher overhead.

## What Changes

- Replace per-directory `markdownFiles.findIndex` matching with a `Map` keyed by filename/stem for O(1) folder-content pairing and perform deterministic sorting once per tree level.
- Add bounded traversal/cancellation scheduling where supported, preserving marker inspection, hidden/ignored/symlink exclusion, deterministic ordering, and metadata cache reuse.
- Consolidate watcher initial discovery into one walk, share directory entries, and use platform recursive watching with a directory-watcher fallback; preserve debounce, suppression, error recovery, and event semantics.
- Keep cache memory-only/outside notebooks and existing ignore/filter rules.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-workspace`: add efficient deterministic hierarchy discovery and watcher setup requirements.

## Impact

- Core: `src/core/notebook/scan.ts` directory matching/sorting/cancellation.
- Host: `src/electron/main/adapters/node-watcher.ts` traversal/watcher strategy.
- Tests/benchmarks: deterministic ordering, cache/race/cancellation/error parity, watcher event batches/suppression, and large-tree startup timings.
