# Proposal

## Why

Users need an on-demand header location entry (title click or Ctrl+L) with tolerant page autocomplete, flush/navigation rules, and Escape cancellation, plus an optional default-off global Breadcrumbs plugin rendering a dedicated hierarchy bar beneath the header that stays independent of location entry and hides outside page surfaces.

## What Changes

- Add Location Pinia store deriving targets from notebook snapshot pages, prefilled query/focus request, ranked accent/case-tolerant `suggestLocations` suggestions, arrow/Enter/pointer resolution, flush/navigation via normal `openContentPath` (pending drafts open Edit without creating files), error toast for unresolved input, and reset on workspace/notebook changes.
- Add LocationEntry combobox UI with suggestions listbox/option labels, keyboard handling, and Escape stopPropagation; replace header title with clickable Enter Location button (Ctrl+L shortcut), preserving no-notebook behavior.
- Add BreadcrumbsBar building the ancestor-to-current trail from the page tree with ancestor navigation buttons and non-link current label; wire global `breadcrumbs` plugin activation from snapshot activePlugins, show dedicated bar beneath header only in Read/Resources page surfaces, hide in Edit/Tasks/disabled, update AppShell layout/slot, add styles/POTFILES, and tests for location keyboard/pointer/navigation/escape/no-notebook and breadcrumbs plugin toggle/ancestors/hiding/location independence.

No spec-level behavior changes (implements notebook-interface location/breadcrumbs requirements).
