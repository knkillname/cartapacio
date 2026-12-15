# Design

## Context

See `proposal.md` for motivation and `specs/note-management/spec.md` for requirements. Today `build_header_actions` in `src/app.rs` defines the header bar `GtkMenuButton` with a `GioMenu` containing `win.rename-note`, `win.move-note`, and `win.delete-note`. Those window actions call request methods in `src/app/manage.rs` that read `selected_note` from shell state; the pending-action variants already carry a `PathBuf`. Sidebar rows are rebuilt from `SidebarEntry::{Section, Note}` values in `src/app/sidebar.rs`, and the sidebar `ListBox` handles row activation and selection.

## Goals / Non-Goals

**Goals:**

- Open a target-aware context menu from sidebar note rows by secondary click and keyboard Menu / `Shift+F10`.
- Reuse the existing note action labels, dialogs, validation, unsaved-changes guard, undo toast, feedback, and sidebar refresh.
- Keep the open editor and selection stable when acting on a non-open note.

**Non-Goals:**

- Context menus for notebook open/create actions or the tasks list.
- New rename, move, delete, or undo behavior; all mutations continue through `src/notebook.rs`.
- Drag-and-drop, multi-selection, or bulk note actions.

## Decisions

### Target-aware note action requests

Refactor the request methods in `src/app/manage.rs` so they accept an explicit note path:

- `request_rename_note_for(path)`, `request_move_note_for(path)`, and `request_delete_note_for(path)` become the single entry points for both menus.
- The header bar actions resolve the path from the open note and call the same methods.
- When the open note has unsaved changes, the existing Save / Discard / Cancel guard stores the pending action with the target path (the existing `PendingAction` variants already carry `PathBuf`) and resumes the action for that path after resolution.
- Rename and move of the open note keep existing behavior, reopening the new path after success. For a non-open target, refresh the notebook and sidebar from disk without opening the target or replacing the open editor content. Delete of the open note clears the editor as today; deleting a non-open note keeps the open editor and shows the same Undo toast.
- Link-rewrite toasts and error feedback remain identical because the underlying notebook operations are unchanged.

Alternative considered: select or open the clicked note before running the action. That would trigger an unsaved guard before the menu can even open, would replace the open editor unexpectedly, and would make the context menu feel destructive rather than local. Passing the target path explicitly is simpler and preserves context.

### Shared note menu definition and target dispatch

Extract the three note actions into one shared menu-definition helper so labels, order, ellipses, and action identifiers cannot drift between menus:

- The header bar Note Menu builds its `GioMenu` with `win.rename-note`, `win.move-note`, and `win.delete-note` and targets the open note.
- Each sidebar note row builds a `GtkPopoverMenu` from the same three entries with a `SimpleActionGroup` attached to the row (the popover's attach widget) whose `rename-note`, `move-note`, and `delete-note` actions capture the row's `PathBuf` and call the target-aware request methods. `GtkPopoverMenu` resolves menu actions from that attach widget, and the row owns the group for the menu's lifetime.
- The menu model is attached with the row as parent and positioned at the pointer (or anchored to the focused row for keyboard activation). GTK handles arrow-key navigation, Return activation, Esc dismissal, and focus restoration.

Alternative considered: routing context actions through the existing `win.rename-note` window actions and mutable "context target" state. That introduces global transient state and a risk of stale or wrong targets; capturing the path in per-popover actions is explicit and race-safe.

### Pointer and keyboard activation on the sidebar

- Add a secondary-button `GtkGestureClick` controller on the sidebar `ListBox`, resolve the row under the pointer with `row_at_y`, and map its index through current `sidebar_entries` to either a note path or a folder section. Blank space returns without opening a menu.
- Add a key controller on the sidebar `ListBox` for the Menu key and `Shift+F10`. If the currently selected row maps to a note or folder row, open the matching context menu anchored to it; otherwise ignore the shortcut.
- Note context menus show `Rename…`, `Move…`, and `Delete`; folder context menus show `New Note in Folder…`, which opens the New Note dialog targeting that section (using the unsaved-changes guard when needed).
- Secondary click does not change the open note or the editor buffer. For keyboard activation the existing row selection identifies the target. The header bar Note Menu remains present only when a note is open and continues targeting that note.
- Selecting an empty folder when no note is open switches the content area to an Empty Folder status page with a `New Note…` action targeting the selected section. Selecting a folder while a note is open or Tasks view is active keeps the current content visible.

Alternative considered: relying only on `GtkListBox` row activation. That only handles pointer primary clicks and keyboard Return, so it cannot distinguish secondary clicks or expose a standard context menu without custom controllers.

### Tests and verification

Unit-test any pure sidebar mapping helper used to resolve a row index to a `SidebarEntry::Note` target, including folder rows returning no target. Verify manually with `GSK_RENDERER=cairo cargo run`: secondary click and Menu/`Shift+F10` on open and non-open notes, folder rows, Esc/arrow/Return keyboard behavior, unsaved guard on the open note, delete undo for open and non-open notes, renamed/moved sidebar refresh, high-contrast and large-text readability, and accessible action labels. Run the strict checks from `AGENTS.md` before finishing.

## Risks / Trade-offs

- [Sidebar rows are rebuilt after every notebook refresh] → Attach controllers per row or resolve the row index against current `sidebar_entries` at activation time so targets stay current and no stale paths are used.
- [Context menu opens on a note deleted or moved on disk] → Existing notebook mutation operations revalidate paths and return errors; show the existing toast/inline feedback and refresh the sidebar from disk.
- [Unsaved current note is modified while acting on another note] → Run the existing Save / Discard / Cancel guard before rename, move, or delete, preserving editor state on Cancel.
- [Keyboard context menu may conflict with list navigation] → Handle only the Menu key and `Shift+F10` with a note row focused, let GTK manage popover navigation and Esc focus restoration, and leave normal arrow/Return list behavior untouched.
