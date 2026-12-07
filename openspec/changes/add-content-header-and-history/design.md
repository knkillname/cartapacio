# Design

## Context

See `proposal.md`. Change 18 routes section-row activation through
`show_section_overview` and sidebar selection through `_on_selection_changed`.
Both need a single navigation entry point so history stays accurate.

## Goals / Non-Goals

- **Goals:** header controls, history, shortcut bindings, breadcrumb title and
  subtitle, disabled ends, placeholder actions.
- **Non-Goals:** the real editor, search UI, page menu contents beyond the two
  placeholders, and persisted history.

## Decisions

### 1. One navigation entry point

`_navigate(node, record=True)` truncates forward entries, avoids duplicate
consecutive entries, records the node, and calls `_render_node`. Sidebar
selection and section-row activation both call it.

`_go_back` and `_go_forward` move the history index and re-render without
recording, then call `_update_history_buttons`. Buttons are sensitive only when
the index allows movement.

### 2. Sidebar selection starts unselected

`Gtk.SingleSelection.set_autoselect(False)` keeps the initial state invalid so
loading a vault shows "No Page Selected" without fabricating a history entry.
The first real selection is therefore the first history entry.

### 3. Parent links come from the node tree

`SidebarNode.parent` is already set while building the tree. `_go_parent`
navigates to the parent when one exists and is a no-op at the root, which keeps
root history untouched.

### 4. Breadcrumb subtitle helper

`_breadcrumb(node)` walks `parent` links and joins names with `" / "`. Pages
show their parent path, or the vault name at the root. Sections show their own
path. Welcome and no-selection clear the subtitle.

### 5. Header controls and placeholders

`_icon_button` builds a `Gtk.Button` with tooltip and accessible label. The
edit control is a `Gtk.ToggleButton`. Search and New Page actions exist and do
nothing until later changes. The page menu is a `Gio.Menu` with New Page and Go
to Parent.

Accelerators are registered on the application: `Alt+Left`, `Alt+Right`,
`Alt+Up`, and the existing `F9`.

## Risks / Trade-offs

- **History holds node references** → The tree is rebuilt on vault load; later
  file changes must clear history when nodes are replaced.
- **No forward-entry pruning beyond truncation** → Standard browser semantics
  are sufficient for the reader.
- **Placeholder actions are inert** → They are intentionally reserved; the
  acceptance only requires their presence and safe activation.
- **Autoselect disabled** → Sidebar selection must be explicit, matching the
  no-selection state.

## Migration Plan

No data migration. UI-only change.
