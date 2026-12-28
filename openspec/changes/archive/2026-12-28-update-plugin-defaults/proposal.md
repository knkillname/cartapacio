# Proposal

## Why

Users want the first-party Productivity plugin available immediately in fresh notebooks while keeping the Tasks Explorer opt-in. The current compiled defaults are the opposite: `tasks-explorer` starts enabled and `productivity` starts disabled, so the default shell does not match the requested workflow.

## What Changes

- Change the compiled shell plugin defaults so `tasks-explorer` is disabled by default and `productivity` is enabled by default.
- Keep descriptor defaults as the single source of truth for fresh preferences, malformed/missing preference fallback, and documentation.
- Update focused core/component tests, the scenario coverage manifest, specs, and user/developer documentation for the new defaults.
- Preserve explicit notebook overrides, stored app preference values, Markdown task-list baseline rendering, and Productivity's first-use layout setup behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-tracking`: register the `tasks-explorer` shell plugin disabled by default while keeping Notebook Settings override controls and baseline task-list rendering unchanged.
- `productivity-workflow`: register the notebook-scoped `productivity` plugin enabled by default and update its default activation scenario.
- `shell-plugins`: update the built-in Productivity plugin descriptor default and activation scenario.

## Impact

- Core: `src/core/features/registry.ts` default descriptor flags, `openspec/specs/productivity-workflow/spec.md` purpose wording, and delta specs for the three modified capabilities.
- Tests/manifest: unit and component default assertions, scenario coverage manifest scenario/test titles, and `openspec/coverage.yaml` updated for the renamed scenarios.
- Localization/docs: user-guide and development pages describing default plugin states, MCP activation, manual verification, locale verification, and spec parity; no new user-facing translatable strings or persistence formats.
