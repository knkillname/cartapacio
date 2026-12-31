# Proposal

## Why

`readProductivityOverview` reads every visible note to discover project metadata on every overview refresh, even though only configured layout notes or notes with productivity metadata matter; this scales poorly with notebook size.

## What Changes

- Record lightweight productivity metadata summaries (project outcome/status, tags, task counts, optional excerpts) in the disposable workspace index when reconcile/save parses changed pages.
- Compute overview from indexed summaries and only read configured inbox/actions/waiting/someday notes; rebuild/update summaries incrementally and preserve malformed-metadata diagnostics and task extraction semantics.
- Keep productivity notes as ordinary Markdown with no shadow database inside notebooks; preserve locale/layout/capture/clarify behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `productivity-workflow`: add indexed overview/project summary behavior and invalidation requirements.

## Impact

- Core: `src/core/productivity/views.ts` and metadata summary helpers.
- Host/index: productivity summary fields in disposable workspace index/reconcile invalidation.
- Tests/benchmarks: overview parity for projects/actions/diagnostics/tags/malformed notes and Don Quijote productivity timings.
