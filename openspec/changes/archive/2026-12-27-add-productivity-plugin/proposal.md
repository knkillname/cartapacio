# Proposal

## Why

Cartapacio can store notes and checkboxes, but it does not help users turn loose thoughts into trusted next actions, group multi-step work into outcome-oriented projects, or review commitments without losing track of them. A first-party, opt-in productivity workflow closes that loop while keeping Markdown notes as the single source of truth, avoiding any trademarked methodology name, and presenting all labels and suggested file layouts in the user's selected interface language.

## What Changes

- Add a compiled, first-party, notebook-scoped shell plugin with stable id `productivity` and localized label (`Productivity`, `Productividad`, `Productivité`, `Produktivität`, `Produttività`, `Produtividade`), disabled by default.
- Add format-preserving `[productivity]` notebook configuration for inbox, actions, waiting, someday, and projects-folder paths. First-time setup suggests localized paths for every shipped interface locale (English, Spanish, French, German, Brazilian Portuguese, Italian), persists the accepted paths explicitly, and never renames or moves notes when the interface language or configured paths change.
- Add application-wide quick capture that appends a raw Markdown list item to the configured inbox without requiring classification, is safe alongside an open editor buffer, supports undo, and is also available through MCP.
- Add an inbox clarification workflow that lets users edit an item and turn it into a discarded item, reference note, someday item, next action, scheduled action, waiting item, immediate action, or a new project with an outcome and first action.
- Add portable, locale-neutral task annotations and project metadata so active projects, next actions, waiting items, scheduled commitments, and someday lists are derived from ordinary Markdown notes and frontmatter without sidecar databases.
- Add productivity views for inbox/clarification, next actions grouped or filtered by context, time, and energy, projects with stalled-project detection, waiting items, scheduled commitments, someday items, and a situational “Today” surface without automatic priority scoring or calendar auto-scheduling.
- Add a resumable weekly review that surfaces inbox residue, upcoming and overdue commitments, projects without a next step, waiting follow-ups, someday items, and loose-end capture, without streaks or automatic edits.
- Add localized controls, accessible names, keyboard operation, non-color-only status cues, and error/undo behavior across every productivity surface.
- Expose read-only productivity overview and raw inbox capture through the existing stdio MCP server, plus a review prompt; classification remains an explicit user action in the desktop app.
- Document the plugin, portable formats, localization/layout behavior, MCP integration, and verification coverage.

## Capabilities

### New Capabilities

- `productivity-workflow`: opt-in productivity plugin surfaces, localized layout configuration, quick capture, inbox clarification, project/action metadata, situational views, weekly review, accessibility, file-safety invariants, and localization across every shipped locale.

### Modified Capabilities

- `shell-plugins`: register the default-disabled, notebook-scoped `productivity` first-party plugin and its activation/entry-point behavior.
- `notebook-configuration`: recognize and validate the `[productivity]` layout table alongside existing notebook settings while preserving format-preserving updates and per-key fallback.
- `mcp-server`: expose productivity overview/capture tools and a productivity review prompt for authorized notebooks with the plugin active, including generated OpenMCP metadata and drift validation.

## Impact

- New pure TypeScript modules under `src/core/productivity/` for layout suggestions/validation, metadata parsing/formatting, capture/classification/project/action operations, and review derivation; extensions to configuration parsing/editing and the shell plugin registry.
- New Electron host operations and IPC/preload contracts for captures, classification, project/action mutations, and layout configuration; renderer content view, quick-capture surface, productivity views, stores, and settings UI gated by `activePlugins`.
- New Markdown/frontmatter conventions using the `productivity` namespace and locale-neutral inline annotations; existing plain tasks remain unchanged and GTD-branded names are not used in ids, paths, metadata, or user-facing text.
- Translation template/catalogs and glossary updated for `es`, `fr`, `de`, `pt_BR`, and `it`; all plugin metadata, messages, accessible names, dates, and suggested layouts covered.
- Shared MCP catalog, runtime handlers, `openmcp.json`, docs, unit/component/contract/electron tests, and the documentation notebook.
- No new database, sidecar state, network access, loopback server, third-party plugin runtime, or Electron/renderer security boundary change.

## Design Preview

```mermaid
flowchart LR
    Capture[Quick Capture] --> Inbox[Configured Inbox note]
    Inbox --> Clarify[Clarification decisions]
    Clarify --> Reference[Normal note]
    Clarify --> Someday[Someday note]
    Clarify --> Action[Next / scheduled / waiting task]
    Clarify --> Project[Project note with outcome]
    Action --> Views[Derived productivity views]
    Project --> Views
    Someday --> Views
    Views --> Review[Resumable review]
    Views --> MCP[Read-only MCP overview]
    Capture --> MCP
```
