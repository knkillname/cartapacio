# Design

## Context

See `proposal.md` for motivation. The sidebar currently flattens the notebook page tree in `src/app/sidebar.rs` into `GtkListBoxRow` widgets backed by a parallel `SidebarEntry` vector indexed by visible row position. Page activation and context-menu handlers resolve rows through that index, and `ShellState` in `src/app/mod.rs` stores it beside the active notebook and selected page. Rows are rebuilt from scratch on navigation, saves, and page-management mutations.

The sidebar uses GNOME HIG navigation patterns: every page row remains activatable, keeps page iconography and subpage indentation, and uses accessible names and tooltips. Collapsible rows must preserve those invariants while adding a disclosure affordance, expansion state, and active-page reveal.

## Goals / Non-Goals

**Goals:**

- Add pointer- and keyboard-operable collapse/expand controls only for pages with subpages.
- Filter descendant rows from the rendered sidebar when their ancestor is collapsed while preserving unchanged page rows and indentation.
- Preserve expansion state across sidebar rebuilds within the active notebook and reveal collapsed ancestors when navigation opens a descendant page.
- Keep the row-index-to-page mapping, page activation, context menus, and accessible naming correct.

**Non-Goals:**

- Persisting collapse state across application restarts or writing it into notebooks or `state.conf`.
- Changing page discovery, page hierarchy, note formats, sidebar journal calendar behavior, or page-management mutations.
- Replacing `GtkListBox` with `GtkTreeListModel`/`GtkListView` or changing the sidebar header/layout.
- Adding bulk expand/collapse-all controls or keyboard shortcuts outside normal disclosure control focus/activation.

## Decisions

### 1. Keep the flattened ListBox pipeline and filter rows from one expansion model

Introduce a UI-independent `SidebarExpansion` helper in `src/app/sidebar.rs` holding the set of collapsed page base paths. Its default state is empty, so every branch starts expanded. `flatten_rows` takes the notebook and expansion state, emits a row with `has_subpages` and `expanded` metadata, and skips recursing into a page's subpages when that page is collapsed. `SidebarEntry` remains parallel to rendered rows because hidden descendants are not appended.

**Alternatives considered:**

- Replace the sidebar with `GtkTreeListModel` and `GtkListView`: standard for tree widgets but would require rewriting row-to-page mapping, context menus, selection, and tests for a small behavior change. Rejected for KISS.
- Rebuild all rows and toggle widget visibility after construction: keeps hidden rows in the ListBox index and complicates keyboard navigation and row-to-entry mapping. Rejected because filtered flattening is simpler and keeps indexes exact.

### 2. Separate the disclosure control from page activation

For a row with subpages, render a compact flat disclosure button before the page icon with a directional symbolic icon (`pan-down-symbolic` expanded, `pan-end-symbolic` collapsed). Leaf rows have no focusable control; use a non-interactive spacer only to align page icons if needed. The disclosure button carries an accessible name identifying its page and action (for example, Collapse/Expand plus the page title), exposes its expanded/collapsed state, and stops pointer/keyboard activation from opening or switching the page. Clicking or activating the rest of the row keeps opening the page. The disclosure callback resolves the page base path and toggles expansion through `SidebarExpansion` before refreshing the sidebar, restoring focus to the rebuilt disclosure control so keyboard operation remains continuous.

**Alternatives considered:**

- Make the entire parent row toggle collapse instead of opening the page: conflicts with the requirement that every page row stays activatable for its own page content. Rejected.
- Use a separate tree header row beside the page row: duplicates page identity and breaks folder-backed page treatment. Rejected.

### 3. Keep expansion state in shell session state and reveal active descendants on navigation

Add a `SidebarExpansion` field to `ShellState` (in `src/app/mod.rs`), reset when the active notebook changes or closes. Sidebar refreshes keep the state for existing paths so collapse/expand survives saves, selection updates, and other rebuilds. Navigation paths that open a page into a new selection expand that page's ancestor prefixes before refreshing so the active row is visible and selected. Refreshes caused by non-navigation updates preserve collapsed branches, and notebook files are never touched.

**Alternatives considered:**

- Persist expansion in `state.conf` or notebook files: unnecessary for this change and would introduce storage-format coupling; rejected for KISS and notebook immutability.
- Always re-expand all ancestors of the active page on every sidebar refresh: would reopen a branch the user just collapsed while the same page stays active. Rejected.

### 4. Architecture and SOLID/DRY/KISS view

```mermaid
classDiagram
    class SidebarExpansion {
        +collapsed_paths
        +is_collapsed(basePath)
        +toggle(basePath)
        +reveal_ancestors(basePath)
        +retain_existing(pages)
    }
    class SidebarRow {
        +label
        +basePath
        +depth
        +hasSubpages
        +expanded
    }
    class SidebarModel {
        +flatten_rows(notebook, expansion)
        +push_page_rows(page, depth, expansion, rows)
    }
    class SidebarList {
        +rebuild_sidebar(list, notebook, expansion, active)
        +build_row(row, title, active)
    }
    class SidebarEntry {
        +basePath
        +contentPath
    }
    class SidebarDisclosure {
        +accessible_name(title, expanded)
        +on_toggle(basePath)
    }
    class ShellState {
        +notebook
        +selected_note
        +sidebarEntries
        +sidebarExpansion
    }

    SidebarList --> SidebarModel : requests visible rows
    SidebarModel --> SidebarExpansion : queries collapsed branches
    SidebarModel --> SidebarRow : builds display metadata
    SidebarList --> SidebarRow : renders rows and controls
    SidebarList --> SidebarDisclosure : wires only parent rows
    SidebarDisclosure --> SidebarExpansion : toggles branch
    SidebarList --> SidebarEntry : emits row-index mapping
    ShellState *-- SidebarExpansion
    ShellState *-- SidebarEntry
```

- **Single responsibility:** expansion state policy lives in `SidebarExpansion`; tree flattening/filtering lives in `SidebarModel`; GTK row/control construction lives in `SidebarList`; shell state only owns session state and refresh coordination.
- **Open/closed and dependency inversion:** sidebar rendering depends on the small expansion query/toggle interface and row metadata, so future tree behaviors can extend row metadata without rewriting activation or context-menu handlers.
- **DRY:** all ancestor visibility, default-expanded behavior, and state retention use one expansion helper reused by flattening, navigation reveal, and disclosure callbacks.
- **KISS:** reuse the existing flattened `GtkListBox` and `SidebarEntry` index contract instead of introducing a new tree model, dependency, or persistent settings surface.

## Risks / Trade-offs

- Clicking the disclosure button might also bubble to the `GtkListBoxRow` and open the page → stop event propagation in the control and verify pointer and keyboard activation in manual UI testing.
- Rebuilding rows after a toggle can drop keyboard focus → restore focus to the rebuilt disclosure control for the same page after the rebuild.
- Collapsed rows are absent from `SidebarEntry`, so stale row indexes in callbacks could open the wrong page → keep row indexes resolved at event time against the current `sidebar_entries` and test flattening/entry mapping with collapsed branches.
- Expansion state can refer to deleted or moved pages after notebook changes → prune paths not present in the refreshed notebook and reset state when switching or closing notebooks.
- Disclosure controls must meet accessibility expectations → expose accessible names including the page title and state, keep logical keyboard focus order, and verify with accessibility tools and keyboard-only operation.

## Migration Plan

No data or note-format migration is required. Implement the expansion model and headless tests, then wire disclosure controls and shell refresh/navigation behavior, update documentation and manual verification guidance, and run the strict checks. Rollback is a normal revert because no notebook or preference files are modified.

## Open Questions

None.
