# Design

## Context

See `proposal.md`. Change 20 made the page state a `PreviewView`. The window
already owns the scanned page nodes, navigation history, and a repository. The
editor must not couple the GTK widget to the filesystem; a GTK-free controller
owns debounce and retry semantics.

## Goals / Non-Goals

- **Goals:** source editing, preview/edit switch, formatting shortcuts,
  debounced atomic saves, validation, banner, flush on navigation/close.
- **Non-Goals:** collaborative editing, syntax diagnostics, a Save button,
  conflict detection, or a New Page dialog (Change 25).

## Decisions

### 1. Page stack inside the page state

The `page` content state becomes a `Gtk.Stack` named `preview`/`edit`. The
existing `PreviewView` and a new `EditorView` are its children. The edit toggle
drives this inner stack; the outer content stack keeps its `page` state name so
existing navigation and tests stay valid.

### 2. GTK-free `Autosave`

`cartapacio.autosave.Autosave` owns a `threading.Timer` and a lock. `schedule`
stores the latest text and resets the timer. `flush` cancels the timer and
writes synchronously. `_write` clears the pending text before calling the save
callback; on `OSError` or `ValueError` it restores the pending text and reports
the error. `cancel` discards unscheduled text.

The save callback is `_save_document`, which:

1. Requires the current page node and vault.
2. Parses the full document with `Page.from_document`.
3. Writes it through `FileSystemPageRepository.write_page`.
4. Replaces the node page with the parsed page.

A missing or invalid header raises `PageDocumentError` (a `ValueError`), so the
file is never replaced by a non-page.

### 3. Main-loop handoff

The autosave callbacks may run on the timer thread. The window uses
`GLib.idle_add` to show the banner or refresh the preview on the main loop.
`_after_autosave_saved` re-renders the preview only when preview mode is
visible, so the editor buffer is not disturbed.

### 4. Navigation and close flush

`_navigate` flushes before recording and rendering the next node. If the flush
fails, navigation stops and the banner explains why. `_on_close_request` flushes
before storing geometry and returns `True` (blocking close) when the flush
fails, so the buffer is not silently lost.

### 5. Editor widget

`cartapacio.editor_view.EditorView` wraps `GtkSource.View` with the Markdown
language, monospace text, word wrap, indentation, and a dimmed front-matter tag.
`set_text` blocks the change handler so loading a page does not schedule an
autosave. `connect_changed` is idempotent. Formatting helpers operate on the
buffer selection and begin/end user actions for undo grouping.

A `Gtk.EventControllerKey` binds `Ctrl+B` and `Ctrl+I`. Undo, redo, clipboard,
and select-all call the native `GtkSourceView`/`Gtk.TextBuffer` operations.

### 6. Save-failure banner

An `Adw.Banner` sits above the toast overlay. `_show_save_error` sets the title
to either "Page header is missing or invalid" or "Could not save page" and
reveals it. A successful edit hides it again.

## Risks / Trade-offs

- **Timer thread** → Save callbacks touch the repository off the main thread;
  the repository is stateless and atomic. UI updates are marshalled through
  `GLib.idle_add`.
- **Blocking close on failure** → Protects unsaved text, but a permanently
  read-only file blocks closing until the user fixes it. Acceptable for v1.
- **No conflict detection** → External edits can be overwritten by an autosave.
  The file watcher integration can add conflict handling later.
- **Formatting is simple wrapping** → It does not toggle existing markers or
  handle nested emphasis.

## Migration Plan

No data migration. UI-only plus a new GTK-free controller.
