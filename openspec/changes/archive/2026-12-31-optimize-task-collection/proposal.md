# Proposal

## Why

Tasks view collection reads every note and calls `extractTasks`, which currently builds a full Markdown AST for every body just to find checkbox list items (measured ~2.15 s on the Don Quijote benchmark).

## What Changes

- Extract task markers with a linear, code-fence-aware lexical scanner/prefilter that avoids full Markdown parsing for notes without candidate task lines.
- Cache per-page task entries (`markerStart`, `markerEnd`, text, checked) in the disposable index keyed by stat content identity; invalidate on save, delete, rename, external change, or malformed reads.
- Keep exact task syntax, code-block exclusion, marker offsets, completion behavior, ignored-folder exclusion, cancellation, and task ordering.
- Preserve task-like text in paragraphs/code as non-tasks and avoid parsing multi-megabyte unrelated notes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-tracking`: add lexical extraction/cache and invalidation behavior for task aggregation.

## Impact

- Core: `src/core/document/markdown.ts` or a new lexical task scanner and `src/core/tasks/index.ts`.
- Host/index: workspace task cache lifecycle and reconcile invalidation.
- Tests/benchmarks: syntax/fence/indent/nested cases, cache invalidation, completion atomicity, and Don Quijote task timings.
