# Design

## Context

See `proposal.md`. The sidebar already builds a `SidebarNode` tree with parent
links, and the content stack has a section state.

## Goals / Non-Goals

- **Goals:** render a section's direct children, activate rows, empty state,
  header title/breadcrumb, New Page action placeholder.
- **Non-Goals:** the create-page dialog, page rendering, search, sort controls,
  and context menus.

## Decisions

### 1. Section stack with list and empty states

The `section` content state is a `Gtk.Stack` named `empty`/`list`. The list is
a `Gtk.ListBox` with `.boxed-list`, wrapped in `Adw.Clamp` and a scrolled
window. The empty state is an `Adw.StatusPage` titled "Empty Section".

### 2. Action rows keyed by name

Each child becomes an `Adw.ActionRow` with the node icon and name. The row's
widget name is the node key, and a dictionary maps that key to the node. This
avoids relying on GObject data APIs, which PyGObject does not support, and on
wrapper object identity.

Sections with children get a `go-next-symbolic` suffix.

### 3. Activation reuses the placeholder state machine

Activating a page row calls the page placeholder with the page name. Activating
a section row calls the section overview recursively, which updates the title
and breadcrumb.

### 4. Breadcrumb follows parent links

`SidebarNode.parent` is set while building the tree. The breadcrumb walks
parents to the root and joins names with `" / "`.

### 5. New Page is a visible placeholder

The content header packs a "New Page" button with action `win.new-page`. The
action exists and does nothing until Change 25 wires the dialog. The button is
visible only in a section overview.

## Risks / Trade-offs

- **Recursive section navigation replaces the previous section view** → There
  is no back stack in this change; Change 19 adds page navigation history.
- **Action rows are rebuilt on each selection** → Simple and avoids stale
  child state; sections are small.
- **New Page is inert** → Clearly a placeholder; the acceptance only requires
  the action.

## Migration Plan

No data migration. UI-only change.
