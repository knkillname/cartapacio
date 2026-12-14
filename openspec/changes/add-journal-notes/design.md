# Design

## Context

See `proposal.md` for motivation and `specs/journal/spec.md` for requirements. This change builds on the notebook core changes (`build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management`) with their managed YAML metadata, sidebar tree, editor, unsaved-changes guard, window-level toast overlay, and primary menu above the sidebar list. This change follows the GNOME HIG. Journal entries stay ordinary Markdown notes in the notebook folder hierarchy.

## Goals / Non-Goals

**Goals:**

- Provide today and chosen-date journal actions with one shared date-to-path and open-or-create rule.
- Follow HIG menu, dialog, keyboard, writing-style, and feedback patterns.
- Reuse notebook scanning, note codec, editor, and sidebar behavior without a special note format or editor mode.
- Keep failure handling safe so an unsuccessful journal action does not disturb the current note or leave a partial note file.

**Non-Goals:**

- Calendar overview views, journal templates, streak tracking, or automatic daily note creation on startup.
- A separate journal storage area outside the notebook or special syntax inside journal notes.
- Preventing users from renaming, moving, or deleting journal notes through normal note actions.
- Importing or migrating journals from other note apps.
- Persistent journal preferences.

## Decisions

### Journal module and shared date rule

Add `src/journal.rs` with pure helpers:

- `journal_relative_path(date: chrono::NaiveDate) -> PathBuf` producing `Journal/YYYY/MM/YYYY-MM-DD.md` with zero-padded numeric components.
- `journal_title(date: NaiveDate) -> String` producing `YYYY-MM-DD`.
- `open_journal_note(notebook, date)` that returns the existing note unchanged, or creates missing folders and a note at the journal path through the note codec, then returns the relative path and whether it was created.

Today's date is read from `chrono::Local::now().date_naive()` when the action runs, so an app left open across midnight uses the new local date on the next activation. Date-picker values are `NaiveDate` values with no timezone conversion.

To create nested journal folders, extend the notebook workspace with a small internal operation that creates a note at a validated relative destination path, creating missing parent folders inside the notebook root. That operation reuses atomic note writing and slug/collision checks. If creating the note fails after new folders were made, newly created empty folders are removed so no partial journal note is left behind; existing notes are never touched.

### Menu actions and HIG date dialog

Place app-specific journal actions in the primary menu above the sidebar list, grouped logically with the existing notebook actions:

- `Today's Journal` (no ellipsis because it acts immediately) with the mnemonic `Ctrl+J` accelerator (`Ctrl` plus a letter per HIG keyboard guidance; no reserved system conflict). Activating it opens today's note in one step.
- `Journal for Date…` (ellipsis because it requires further input) opens a modal `AdwDialog` action dialog attached to the window. The dialog has a header bar, a heading describing the action, and buttons with Cancel first and a specific affirmative `Open` label. Initial keyboard focus goes to the calendar; Esc activates Cancel, and Return activates Open. The calendar supports arrow-key navigation and exposes accessible names for controls.

Following the HIG writing style, menu items and dialog buttons use header capitalization and short wording; date titles use the ISO date format. Popovers were considered, but the HIG action-dialog pattern handles the calendar focus, Cancel/Open buttons, and keyboard behavior more clearly.

### Opening flow and feedback

Both journal actions call the same open-note flow used by the sidebar:

1. Compute the target relative path.
2. If the file exists, load it through the note codec; malformed front matter uses the existing note error placeholder and the current note stays open.
3. If missing, create it with title `YYYY-MM-DD` and managed `created`/`updated` timestamps, refresh the notebook sidebar snapshot, and select the note.
4. When switching away from a modified note, reuse the existing HIG Save/Discard/Cancel guard before completing journal navigation.

Journal notes are not marked specially in the file system; they appear as nested `Journal` → year → month sections because the existing sidebar mirrors folders. Normal note actions remain available for them. Open or creation failures show a short toast in the window-level `AdwToastOverlay` rather than a modal error dialog, keeping non-critical feedback non-disruptive; titles use the HIG informal heading style. No custom CSS or new system libraries are needed.

### Tests

Unit tests in `src/journal.rs` and `src/notebook.rs` use fixed dates and temporary notebook folders to verify zero-padded paths, leap-day dates, creating a missing note with front matter and folders, opening an existing note without modifying its bytes, and failure when the journal path cannot be created. Manual verification with `GSK_RENDERER=cairo cargo run` covers menu actions, `Ctrl+J`, date dialog keyboard behavior, unsaved-changes interaction, sidebar display, toast errors, high-contrast/large-text readability, and accessible names.

## Risks / Trade-offs

- [Journal path can be blocked by an existing file named `Journal` or read-only folder] → Return a clear error, remove newly created empty folders, and keep the current note open with a toast.
- [Users may rename or move a journal note, so the dated path disappears] → Treat journal notes as normal notes; reopening that date creates a new note at the canonical path and this behavior is documented.
- [Local date changes at midnight while the app is open] → Resolve "today" when the action runs rather than caching it at startup.
- [Nested year/month sections are deeper than the HIG general one-level navigation guidance] → The user-chosen folder layout requires the plain-file hierarchy for journal organization; keep the sidebar clean with clear section labels.
- [Creating several new nested folders could leave empty folders on failure] → Track folders created by the action and remove only those that remain empty when note creation fails.
