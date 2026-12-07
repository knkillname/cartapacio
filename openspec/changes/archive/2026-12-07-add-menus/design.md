# Design

## Context

See `proposal.md`. Change 21 left a page menu placeholder with two items. The
window already has a sidebar header, a content header, section rows, and a
sidebar tree. Menu actions may be placeholders until their feature changes land.

## Goals / Non-Goals

- **Goals:** primary, page, and context menu structure, placement, grouping,
  keyboard access, and accessible names.
- **Non-Goals:** implementing rename/move/delete/preferences/about behavior,
  submenus, or menu item icons.

## Decisions

### 1. Static `Gio.Menu` builders

`_build_primary_menu`, `_build_page_menu`, and `_build_section_menu` construct
menus with `append_section` groups. Item labels use header capitalization and
ellipses for commands that will open a dialog. No menu has submenus or more than
twelve top-level items.

### 2. Primary menu lives in the sidebar header

A `Gtk.MenuButton` with `open-menu-symbolic` is packed at the end of the sidebar
header. It has the tooltip and accessible name "Main Menu" and points at the
primary menu. The content header keeps the page menu.

### 3. Context popovers attach only while showing

A `Gtk.PopoverMenu` parented to a `Gtk.ListBox` while `remove_all()` runs
re-enters GTK's child removal and loops. The popovers are therefore created
unparented. `_attach_popover` pops down and unparents any previous parent before
attaching to the current list; `_close_context_menus` detaches both popovers
before replacing section rows or closing the window.

### 4. Resolving the row under the pointer

Sidebar context clicks use `Gtk.Widget.pick` at the gesture coordinates, walk
ancestors to `Gtk.TreeExpander`, and read its `Gtk.TreeListRow`. Section
overview clicks walk to `Adw.ActionRow` and map its widget name back to the
`SidebarNode` in `_section_rows`.

`Menu`/`Shift+F10` use the selected sidebar node or the selected/first section
row. Both paths call `show_sidebar_context` or `show_section_context`, which
select the page or section menu model.

### 5. Placeholder actions

Every menu item references a window action. A loop registers the preferences,
shortcuts, help, about, page, and section action names with a shared no-op
handler. Later changes replace the handlers without changing the menus.

## Risks / Trade-offs

- **Context menus depend on widget picking** → It follows the actual rendered
  row and avoids duplicating row state; tests call the same entry points.
- **Popover parenting is manual** → Required to avoid the GTK child-removal
  loop; `_close_context_menus` keeps it bounded.
- **Placeholder actions are inert** → Intentional until Changes 23–26 land.
- **No menu icons** → HIG permits text-only menus; simpler and consistent.

## Migration Plan

No data migration. UI-only change.
