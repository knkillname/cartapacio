# Proposal

## Why

The preview is read-only. Users need to edit Markdown with a native Adwaita
source editor that saves automatically, validates the page header, and surfaces
failures without losing the buffer.

## What Changes

- Add a `GtkSourceView` 5 editor with Markdown highlighting and the front-matter
  block visually marked.
- Replace the page state with a preview/editor `Gtk.Stack`.
- Wire the edit toggle to the stack and focus the editor.
- Add undo, redo, cut, copy, paste, select all, bold, and italic operations.
- Bind `Ctrl+B` and `Ctrl+I` to wrap the selection.
- Add a GTK-free debounced `Autosave` controller using atomic page writes.
- Flush pending edits on navigation, preview toggle, and window close.
- Validate the whole document before writing; never save a document without a
  valid Cartapacio header.
- Show an `Adw.Banner` on save failure and keep the buffer and pending text.
- Allow the future New Page flow to open a page directly in edit mode.

## Capabilities

### New Capabilities

- `page-editor`: Markdown source editing, formatting operations, debounced
  autosave, validation, and failure reporting.

### Modified Capabilities

None.

## Impact

- New `cartapacio.autosave` (GTK-free) and `cartapacio.editor_view` modules.
- `CartapacioWindow` gains a page stack, editor, banner, and autosave wiring.
- `GtkSource` and `Gdk` pinned in bindings.
- New integration and UI tests.
