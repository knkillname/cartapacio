# Tasks

## 1. Autosave controller

- [x] 1.1 Add the GTK-free `Autosave` with debounce, flush, cancel, and pending state; verify the latest document wins and flush is immediate.
- [x] 1.2 Add validation and write-failure retention with callbacks; verify invalid documents and OSErrors keep the pending buffer and the file.
- [x] 1.3 Add integration tests for debounce, flush, cancel, invalid headers, and retry after a write failure.

## 2. Editor widget

- [x] 2.1 Add `EditorView` with GtkSourceView Markdown highlighting, front-matter styling, and change wiring; verify the full document loads.
- [x] 2.2 Add undo, redo, cut, copy, paste, select all, bold, and italic; verify selection wrapping and undo/redo.
- [x] 2.3 Bind `Ctrl+B` and `Ctrl+I`; verify both shortcuts wrap the selection.

## 3. Window integration

- [x] 3.1 Add the preview/edit page stack and wire the edit toggle; verify the page opens in preview and switches to the focused editor.
- [x] 3.2 Wire buffer changes to autosave and apply the save at the debounce or flush; verify typing updates the file and preview.
- [x] 3.3 Flush on navigation and close; verify pending edits are written first.
- [x] 3.4 Add the save-failure banner and header validation; verify invalid headers and write failures keep the buffer and reveal the banner.
- [x] 3.5 Add `start_editing` for the future New Page flow; verify it opens the current page in edit mode.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_editor.py`; verify modes, editing, autosave, formatting, undo/redo, banner, and failure retry.
- [x] 4.2 Update the GTK-free import boundary test and verify `cartapacio.autosave` imports without `gi`.
- [x] 4.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.4 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
