# Design

## Context

This change builds on the notebook core changes (`build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management`): it assumes the HIG libadwaita shell with header bar, navigation sidebar, and window-level `AdwToastOverlay`, the notebook workspace, note codec with managed YAML timestamps, strict Markdown preview, editor stack, and error feedback. This change follows the GNOME HIG. See `proposal.md` for motivation and `specs/task-tracking/spec.md` for observable behavior. Notes are plain `.md` files and the existing preview parser uses `pulldown-cmark`.

## Goals / Non-Goals

**Goals:**

- Extract pending Markdown task list items across notes and complete them by editing only the checkbox marker in the source file.
- Share task list recognition between preview and the Tasks view.
- Present aggregated tasks with HIG list-view, typography, placeholder, accessibility, keyboard, and feedback patterns.
- Reuse the normal note save path so metadata preservation and timestamps stay consistent.

**Non-Goals:**

- Unchecking completed tasks from the Tasks view, task due dates, priorities, tags, filtering, sorting, or reminders.
- Editing task text directly in the Tasks view.
- Parsing task text from continuation lines or nested paragraph content; only text after the marker on the same line is shown.
- A task database, background scanner, or file watcher.
- Interactive task checkboxes inside the preview; preview rendering is read-only for checkboxes in this change.

## Decisions

### Shared task parsing

Add `src/tasks.rs`. Extend the Markdown configuration in `src/markdown.rs` to enable `pulldown-cmark`'s GFM task list extension (`Options::ENABLE_TASKLISTS`) for preview parsing and task extraction. Keep all other strict options unchanged so CamelCase text and bare URLs remain plain.

`extract_tasks(note_body)` iterates `pulldown_cmark::Parser::new_ext(body, options).into_offset_iter()` and records each `Event::TaskListMarker(checked)` with:

- the marker byte range in the body,
- checked state,
- task text from the marker to the end of that line, trimmed,
- the line/source text needed for display.

Using the parser rather than a line regex ensures task-like text inside fenced code blocks is ignored and matches preview behavior. The marker range identifies the exact `[ ]`/`[x]`/`[X]` bytes used later for toggling.

### Aggregation and completion

`collect_pending_tasks(notebook)` reads the current notebook tree, loads each note through the note codec to get its title, extracts tasks, and returns unchecked items with source note relative path, note title, task text, and marker range. Malformed or unreadable notes are skipped during aggregation and reported once with a short toast so one bad file does not block the view.

`complete_task(root, note_relative_path, marker_range)` reads the note from disk, verifies the bytes at `marker_range` are exactly `[ ]`, replaces them with `[x]`, and saves the note through the normal note codec/atomic save path. That preserves unknown front matter fields and all other body bytes while refreshing `updated`. If the bytes no longer match because the file changed externally, return an error, refresh the list, and leave the file unchanged. Completion only marks tasks done; the pending list omits them afterward. Failures show a short toast (`Couldn't complete task` style, informal heading style) and leave the task pending.

### Tasks view control, list view, and navigation

Add a header bar toggle button with a standard symbolic checklist icon, an accessible name and header-capitalized tooltip `Tasks`, and a visible pressed state when the Tasks view is active. Activating it shows the Tasks view in the content area; activating it again returns to the previous note content. Switching from an edited note to the Tasks view goes through the existing unsaved-changes guard.

The Tasks view uses the HIG list-view pattern for dynamic lists: a `GtkListView` backed by a `gio::ListStore` of pending tasks, built with a `SignalListItemFactory`. Each row contains a `GtkCheckButton` and a vertical text block with the task text in body style and the source note title as dim caption text. The list is constrained to a comfortable maximum width and has sensible minimum width for adaptive scaling. The empty list shows a symbolic `AdwStatusPage` with the heading `No Pending Tasks` and short guidance (for example, `Add tasks to notes with - [ ]`), using neutral tone and no trailing period in the short heading.

Checkbox accessible names include both the task text and the effect of toggling, for example `Mark "Buy milk" as done`; checkbox labels avoid negative wording. Rows activate on a single click on the task text or with Return when focused, opening the source note through the existing open-note workflow and selecting it in the sidebar. Checkbox toggling is independent of row activation. There are no double-click or hover-only actions, focus is visible, and all controls are comfortable single-click targets.

### Preview task rendering and typography

Preview renders task list items with distinct checkbox shapes (`☐` for pending and `☑` for done) so checked and unchecked states do not rely on color alone. The editor continues to show raw `- [ ]` and `[x]` text. UI copy follows HIG writing style: header capitalization for headings, menu items, buttons, and tooltips; sentence capitalization for descriptions and checkbox labels; short headings without periods; standard libadwaita typography classes and no hard-coded fonts. The view remains readable with high contrast and large text.

### Tests and dependencies

No new crates or system libraries are expected. Unit tests in `src/tasks.rs` use temporary notebooks to verify extraction of pending and done tasks, code-block exclusion, multiple notes, marker spans, byte-preserving completion with refreshed `updated` timestamp, preservation of unknown front matter, and error handling for missing or unwritable notes. Preview rendering is verified through Markdown tests plus manual inspection with `GSK_RENDERER=cairo cargo run`. Manual checks cover single-click and keyboard-only use, accessible names, high-contrast/large-text readability, empty placeholder, and toast errors.

## Risks / Trade-offs

- [File may change between listing tasks and toggling a checkbox] → Verify the exact marker bytes at the stored range before writing; on mismatch show a toast error and refresh the list.
- [Task-like text in malformed notes cannot be read] → Skip those notes, show a short toast, and keep the rest of the list usable.
- [Same-line task text ignores continuation lines] → Document the limitation; ensure the spec and README examples only use single-line tasks.
- [Synchronous scanning of every note when opening the view may pause on large notebooks] → Accept for this version; re-scan on demand rather than maintaining a background index.
- [Task rows contain two text lines plus a checkbox, slightly richer than the simplest list row] → Use body and dim caption typography to keep hierarchy clear and verify readability in list-view pattern review.
