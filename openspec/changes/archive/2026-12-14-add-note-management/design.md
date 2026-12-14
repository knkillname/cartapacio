# Design

## Context

See `proposal.md` for motivation and `specs/note-management/spec.md` for requirements. This change builds on `build-notebook-shell` (HIG libadwaita shell with `AdwNavigationSplitView`, primary menu above the sidebar, and window-level `AdwToastOverlay`), `add-note-format` (`src/note.rs` codec and atomic save), and `add-note-editor` (sidebar selection, editor, unsaved guard, error dialogs). This change follows the GNOME HIG. Notebook folders are plain directories and note filenames are slugs.

## Goals / Non-Goals

**Goals:**

- Implement safe create, rename, move, and delete operations inside the notebook root with deterministic slug filenames and collision rejection.
- Wire note management actions, HIG action dialogs, inline validation, and undoable deletion feedback into the interface with state refresh and error handling.
- Return old and new relative paths so the later `add-markdown-links` change can rewrite links without changing these interfaces.

**Non-Goals:**

- Rewriting links in other notes after rename or move (owned by `add-markdown-links`).
- Creating, renaming, moving, or deleting folders from the interface.
- A persistent trash store or undo across app exit; undo is offered while the deletion toast is active.
- File watching, drag-and-drop moves, or inline title editing in the sidebar.
- Stacking modal dialogs on top of action dialogs.

## Decisions

### Mutation operations in the notebook workspace

Extend `src/notebook.rs` with operations returning path changes, e.g. `NoteChange { old_path, new_path }`:

- `create_note(root, section_rel, title)` derives the slug in the target section (or root), serializes a new note through the note codec, writes atomically, and returns the new path.
- `rename_note(root, note_rel, new_title)` derives the slug for the same folder, rejects an existing target, serializes the updated note with only `title` changed (preserving body, `created`, `updated`, and unknown metadata), writes the new file atomically, and removes the old file only after success.
- `move_note(root, note_rel, destination_section_rel)` validates the destination folder is inside the notebook, rejects collisions, and renames the file within the notebook root while preserving bytes.
- `delete_note(root, note_rel)` reads the exact file bytes, removes the file permanently, and returns a `DeletedNote { relative_path, bytes }` snapshot for the UI undo action.
- `restore_deleted_note(root, deleted)` validates the original path is inside the notebook and still free, writes the original bytes atomically without rewriting metadata, and returns the restored relative path.

Slugging lowercases Unicode alphanumeric runs, joins runs with single `-` characters, drops other characters, and falls back to `note` when the result is empty. All relative paths are normalized and checked to remain inside the canonical notebook root and not target hidden entries or symlinks. Every operation checks the target does not exist and returns a specific collision error rather than overwriting. Mutation functions are UI-independent and testable with temporary folders.

Atomic write handles new notes, rename metadata updates, and undo restore. Rename writes the new path first and then removes the old path; if the write fails, the old note remains untouched. Move uses a same-filesystem rename inside the notebook root.

### Header bar actions and secondary note menu

Follow HIG header bar and menu patterns:

- New Note is a leading header bar icon action with accessible name and header-capitalized tooltip `New Note…` and standard `Ctrl+N`. It opens a modal action dialog asking for a title; the target is the selected sidebar section or the notebook root.
- When a note is open, add a secondary note menu button at the trailing side of the header bar with accessible name and tooltip `Note Menu`. Its items are `Rename…`, `Move…`, and `Delete` in header capitalization. Ellipses mark actions that ask for further input; `Delete` has no ellipsis because it acts immediately and offers undo.
- Keep the primary menu above the sidebar list unchanged and avoid putting many controls in the header bar; context-specific controls appear only when a note is open.
- Every header bar control has a header-capitalized tooltip and accessible name. All actions work with single click and keyboard; no hover-only or double-click actions.

### HIG action dialogs and inline validation

New Note, Rename, and Move use modal `AdwDialog` action dialogs attached to the window, each with a header bar, a heading describing the action, and two primary buttons: Cancel first and a specific affirmative label (`Create`, `Rename`, `Move`). Initial keyboard focus goes to the first control (title entry or folder list), Esc activates Cancel, and Return activates the affirmative action. Text fields have placeholders/labels using HIG capitalization, and title validation errors (blank title, collision, or filesystem failure) appear inline inside the dialog without stacking another dialog; the dialog stays open and focus remains usable. The Move folder list uses a small `.boxed-list` with selectable folder rows including the root, as the HIG recommends boxed lists for short static lists.

If the affected note is open with unsaved changes, the existing Save/Discard/Cancel guard runs before the mutation. After every successful mutation the sidebar is rebuilt from a fresh scan to stay faithful to disk.

### Undoable deletion and feedback

Following the HIG principles of being considerate and preferring undo over confirmation dialogs, `Delete` removes the note immediately and shows a short toast in the shell's window-level `AdwToastOverlay`: informal heading-style title `Note deleted` with an `Undo` action. The deleted snapshot stays in UI state only while the toast is active. Activating Undo calls `restore_deleted_note`; if the original path is now occupied or writing fails, show a short toast error and leave the note deleted. When the toast expires or is dismissed, the snapshot is dropped and the deletion is final. If the deleted note was open, the editor clears to a placeholder; if Undo restores it, the sidebar refreshes and the restored note is available again.

Non-validation failures outside a dialog use short toast errors rather than disruptive modal dialogs, following the HIG error-dialog guidance. All UI copy follows HIG writing style: header capitalization for headings, buttons, menu items, and tooltips; sentence capitalization for descriptions and placeholders; no trailing periods in short labels; English per repository rules.

### Tests

Unit tests in `src/notebook.rs` use temporary folders to verify slug generation including punctuation fallback, create in root and section, create collision, rename metadata/body preservation, rename collision, move success/collision across nested folders, delete and undo restore including preserved bytes and conflict failure, and path containment. UI flows are verified manually with `GSK_RENDERER=cairo cargo run`: header bar controls, dialogs and keyboard behavior, inline validation, undo toast and conflict, refresh, unsaved guard integration, high-contrast/large-text readability, keyboard-only use, and accessible names/tooltips. No new dependencies are required.

## Risks / Trade-offs

- [Rename across nested folders could hit a collision or leave a partial state] → Validate target before writing, write the new file atomically, remove the old file only after success, and return precise errors.
- [Unicode title slugging can produce unexpected names] → Use deterministic lowercase alphanumeric runs, verify with tests, and keep the original title verbatim in YAML metadata.
- [Undo snapshot exists only while the toast is active and is lost if the app closes] → Document this limitation; it follows the HIG preference for non-blocking undo over confirmation dialogs.
- [Restoring a deleted note can conflict with a new file at the same path] → Reject restore with visible error feedback and never overwrite the new file.
- [External changes between scan and mutation could race] → Check source and target existence at operation time and report errors while leaving disk state consistent.
