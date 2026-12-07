# Design

## Context

See `proposal.md`. Menus, context menus, search, and the editor already had
keyboard entry points. The gaps were discoverability, explicit focusability,
and accessible labels on large surfaces.

## Decisions

### 1. Accelerators match common actions

`F2` renames, `Ctrl+Shift+N` creates a child page, `Ctrl+Shift+M` moves, and
`Ctrl+Shift+A` adds an attachment. Existing `Ctrl+N`, `Ctrl+F`, `Ctrl+,`,
`Ctrl+?`, and `F9` remain.

### 2. Shortcut dialog mirrors the action map

A Page section lists the new actions with the same accelerator strings used in
`_install_accels`.

### 3. Focusable large surfaces

The sidebar list, section list, search results, search entry, GtkSourceView, and
WebKit preview are explicitly focusable. List views keep GTK's arrow navigation;
section rows keep `row-activated` for Enter.

### 4. Accessible names

Icon-only buttons keep tooltips and `Gtk.AccessibleProperty.LABEL` values. Major
lists and the content stack gain labels such as Pages, Section contents, Search
results, Page content, Markdown source, and Rendered page.

### 5. Context menus and activation

Existing Menu/Shift+F10 handlers and section row activation remain the keyboard
paths for context actions and opening rows.

## Risks / Trade-offs

- **F2/Delete-style shortcuts can conflict with text widgets** → Only F2 is
  added here; Delete remains a menu action so it cannot delete editor text.
- **Focusable WebView** → Allows keyboard focus without enabling JavaScript.
- **Accelerator normalization** → GTK may order modifiers differently; tests
  accept the normalized form.
