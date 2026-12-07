# Design

## Context

See `proposal.md`. The vault scanner already returns sections and pages in the
required order. The window has an empty sidebar stack and a `toggle-sidebar`
action from Change 16.

## Goals / Non-Goals

- **Goals:** render the scanned tree, select rows, empty state, persist
  expansion, and bind F9.
- **Non-Goals:** page rendering, section overview rows, search, context menus,
  and selection restoration across restarts.

## Decisions

### 1. GObject node plus TreeListModel

Each row is a `SidebarNode` GObject with `name`, `key`, `is_section`,
`icon_name`, and a `Gio.ListStore` of children. A `Gtk.TreeListModel` wraps the
root store; its create function returns a node's child store when non-empty.

The list view uses `Gtk.SignalListItemFactory`. Setup creates a
`Gtk.TreeExpander` around a horizontal icon and label. Bind sets the row on the
expander and fills the icon and label.

### 2. Selection drives the content placeholder

A `Gtk.SingleSelection` wraps the tree model. On selection change the window
reads the flattened row and chooses the section or page placeholder. Titles use
the selected name.

### 3. Sidebar stack

The sidebar content is a `Gtk.Stack` with `empty` and `list` states. The empty
state is an `Adw.StatusPage`; it changes from "No Wiki Folder" to "Empty Wiki
Folder" when a loaded vault has no pages.

### 4. Expansion persistence

Expanded section keys are collected by walking the flattened tree model and
stored in the `expanded-sections` GSettings key. Loading a vault expands every
saved key; expanding a parent while restoring adds its children to the model,
so a position-based while loop visits them.

Rows connect to `notify::expanded`; watched rows are tracked by object identity
to avoid duplicate handlers. The GObject data API is unsupported by PyGObject,
so a set of `id(row)` values is used instead.

### 5. F9

The application receives `win.toggle-sidebar` with the `F9` accelerator.

## Risks / Trade-offs

- **Row objects are PyGObject wrappers** → Identity-based watching avoids the
  unsupported data API; rows are stable for a model lifetime.
- **Expansion restore is positional** → A while loop re-reads the growing model
  so nested saved sections expand in order.
- **No row filtering yet** → Ignored files never enter the tree, so the
  sidebar already excludes them.

## Migration Plan

No data migration. The new settings key defaults to an empty list.
