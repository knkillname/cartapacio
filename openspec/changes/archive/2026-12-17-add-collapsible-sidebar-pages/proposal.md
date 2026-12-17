# Proposal

## Why

The sidebar currently flattens every page and subpage into always-visible rows. Notebooks with deep or broad page hierarchies become long, hard to scan, and require scrolling past unrelated branches even when users only need one section. Pages that contain subpages should expose a standard tree disclosure control so users can collapse and expand branches without losing access to the page itself.

## What Changes

- Add an accessible collapse/expand disclosure control to every sidebar row whose page has one or more subpages; leaf pages keep their current direct page row and have no disclosure control.
- Keep branches expanded by default, hide all descendant rows when a page is collapsed, and restore them when expanded.
- Preserve collapse state across sidebar refreshes within the active notebook while keeping leaf-page rows, indentation, page iconography, active selection, and context menus working as before.
- Automatically reveal the active page by expanding collapsed ancestors when navigation opens a descendant page from a link, history entry, task, move, or undo.
- Update sidebar documentation and manual UI verification guidance for collapsible page branches.
- Keep notebook files, page discovery, and note formats unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-interface`: Sidebar notebook index now requires collapsible page branches with expandable/collapsible rows only for pages with subpages, preserved expansion state, active-page reveal, and accessible disclosure controls.

## Impact

Affected code is limited to the sidebar UI and shell state (`src/app/sidebar.rs`, `src/app/mod.rs`, `src/app/shell.rs`, `src/app/connections.rs`, and related tests), plus documentation under `docs/`. Page discovery, note storage, preferences, plugins, and dependencies remain unchanged.

```mermaid
classDiagram
    class SidebarExpansion {
        +isCollapsed(basePath)
        +toggle(basePath)
        +reveal(basePath)
        +retainExisting(paths)
    }
    class SidebarRow {
        +label
        +basePath
        +depth
        +hasSubpages
        +expanded
    }
    class SidebarModel {
        +flattenRows(notebook, expansion)
    }
    class SidebarList {
        +rebuildSidebar(notebook, expansion, active)
        +buildRow(row)
    }
    class SidebarEntry {
        +basePath
        +contentPath
    }
    class ShellState {
        +sidebarEntries
        +sidebarExpansion
    }

    SidebarList --> SidebarModel : asks visible rows
    SidebarModel --> SidebarExpansion : filters collapsed branches
    SidebarModel --> SidebarRow : produces
    SidebarList --> SidebarRow : renders controls
    SidebarList --> SidebarEntry : maps row indexes
    ShellState *-- SidebarExpansion
    ShellState *-- SidebarEntry
```

The design keeps expansion policy in one UI-independent helper (DRY), separates row filtering and disclosure controls from page activation and context menus (SOLID single responsibility), and extends the existing flattened ListBox pipeline without introducing a new dependency or nested widget tree (KISS).
