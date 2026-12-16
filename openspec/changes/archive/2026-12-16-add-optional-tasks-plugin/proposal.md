# Proposal

## Why

The pending-tasks explorer is always mounted in the header bar and content stack, even though it is an optional workflow for users who want a notebook-wide task list. Making it a compile-time optional plugin lets users control that workflow from Preferences while keeping the shell and Markdown task preview focused on core behavior. At the same time, all optional features available so far should work out of the box by default and remain one switch away from being disabled.

## What Changes

- Add a compile-time static plugin registry for optional shell plugins, with stable kebab-case identifiers, display metadata, default-enabled state, availability, and validation.
- Register a `tasks-explorer` shell plugin that is enabled by default.
- Change the existing Markdown capabilities (`toc`, `math`, `mermaid`, and `page-information`) to be registered enabled by default while keeping each one disableable in Preferences.
- Persist shell-plugin enablement alongside existing Markdown capability preferences outside notebooks, ignoring unknown identifiers and falling back safely on malformed files.
- Generate an accessible plugin preference row for the tasks explorer and apply changes immediately.
- Show the header bar Tasks toggle and make the Tasks view reachable only while the `tasks-explorer` plugin is enabled; disabling it while active leaves the Tasks view and restores the note or placeholder content.
- Keep Markdown task list parsing, preview checkbox rendering, and task completion core behavior unchanged when the plugin is disabled.
- Update documentation and specs to describe the static plugin model, enabled-by-default capabilities and plugin, and the conditional tasks explorer.

## Capabilities

### New Capabilities

- `shell-plugins`: Compile-time registry of optional shell plugins, generated preferences, persisted enablement state, and activation contract.

### Modified Capabilities

- `task-tracking`: The Tasks view toggle and view availability depend on the `tasks-explorer` plugin being enabled, and the plugin is enabled by default.
- `page-toc`: The `toc` capability is enabled by default instead of disabled by default.
- `latex-math`: The `math` capability is enabled by default instead of disabled by default.
- `mermaid-diagrams`: The `mermaid` capability is enabled by default instead of disabled by default.
- `page-information`: The `page-information` capability is enabled by default instead of disabled by default.

## Impact

- Adds a UI-independent plugin registry module under `src/` with unit tests and rustdoc examples.
- Extends preference persistence and the generated Preferences dialog to include shell plugins.
- Changes descriptor default flags and related tests for existing Markdown capabilities.
- Gates tasks UI widgets, toggle visibility, shortcuts, and mode transitions in `src/app/` on plugin state.
- Keeps `src/tasks.rs` and Markdown task list preview independent of the plugin.
- Updates `openspec/specs/` for task tracking, page TOC, LaTeX math, Mermaid diagrams, and Page Information, adds `openspec/specs/shell-plugins/spec.md`, and updates `README.md`.
