# Proposal

## Why

Crash-recovery capture sends and atomically writes the full title/body snapshot after a short debounce on every edit pause; for multi-megabyte notes this repeated full-body IPC serialization and fsync can cause UI stalls.

## What Changes

- Debounce and schedule recovery snapshot serialization/writes off the main interaction path for large bodies while preserving recovery content, timestamps, atomic replacement, workspace/page validation, and startup recovery behavior.
- Avoid redundant writes when the draft content hash/title is unchanged; cap/checkpoint serialization overhead with incremental or background snapshot persistence without losing the latest recoverable draft.
- Keep recovery files under the app state directory only, never inside notebooks, and preserve cleanup/discard/restore semantics.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `note-editor`: add non-blocking, deduplicated crash-recovery capture requirements for large edits.

## Impact

- Renderer/store and host: `src/renderer/src/stores/notebook.ts`, recovery store/adapter, IPC payload handling.
- Tests/benchmarks: recovery capture/restore/discard parity, unchanged-body suppression, large-note typing/save latency and write timings.
