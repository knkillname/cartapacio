# Proposal

## Why

Warm reconcile still spends time comparing entries with `JSON.stringify` over full normalized bodies and rewrites the entire multi-megabyte index snapshot with sync fsync on every refresh; this undermines incremental reuse and can block the main process.

## What Changes

- Replace `JSON.stringify` entry equality in `reconcileIndex` with reference/scalar field comparisons and reuse references for unchanged entries.
- Avoid rewriting the full cache snapshot when no entry/generation changed; persist index updates off the main thread/debounced with atomic replacement outside notebooks.
- Optimize `normalizeText` with a precomputed folding strategy that preserves exact output, reducing normalize cost for large changed documents.
- Keep index versioning, corrupt/stale rebuild, workspace keying, disposable semantics, and no-notebook-write guarantees.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-performance`: add non-blocking index reconciliation/persistence and normalization efficiency requirements.

## Impact

- Core: `src/core/search/snapshot.ts`, `src/core/search/normalize.ts`, index cache serialization.
- Host: `src/electron/main/notebook/service.ts`, workspace cache persistence and worker/debounce wiring.
- Tests/benchmarks: index reuse counts/invalidation, exact normalize parity, cache write suppression, and Don Quijote warm reconcile timings.
