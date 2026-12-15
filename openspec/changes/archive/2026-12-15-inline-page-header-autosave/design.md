# Design

## Context

See `proposal.md` for motivation and the delta specs for required behavior. The current editor stores a parsed `Note` in `ShellState`, keeps a `modified` flag by comparing the editor body to `note.body`, and only writes when the user activates the Save action or answers the Save / Discard / Cancel dialog. `PendingAction` defers navigation and management actions behind that dialog. The page title is a read-only `GtkLabel` populated from YAML `title`; file naming is centralized in `notebook::slugify_title`, `create_note`, and `rename_page`, with `Note.metadata` preserving unknown YAML.

Libadwaita offers `AdwBanner` for persistent states and `GtkEntry` for inline single-line property editing. The existing action dialog shell in `src/app/manage.rs` is reused for folder, move, and sidebar rename dialogs; properties is a different content-item surface and should not use action-dialog Save/Cancel semantics.

## Goals / Non-Goals

**Goals:**

- Make body saving automatic, debounced, and flushable synchronously before any navigation, mutation, or window close.
- Make the inline title field the canonical editing surface for page identity, sharing one rename implementation with sidebar rename and creation.
- Keep untitled naming and display-title fallback in the library so sidebar, page header, move destinations, and journal pages agree.
- Add tag editing and read-only timestamps without exposing raw YAML or disturbing unknown metadata.
- Remove the unsaved-guard state machine and explicit Save UI to simplify the shell.

**Non-Goals:**

- No file watcher or external-change detection.
- No multi-window editing or concurrent editing conflict resolution.
- No schema migration or manifest file.
- No generic nested-YAML metadata editor; only string `tags` is first-class editable metadata.
- No change to Markdown parsing, preview rendering, link resolution, task tracking, or journal path layout.

## Decisions

### 1. Autosave coordinator and flush gate

Add an autosave coordinate inside `ShellState` (rather than a separate GTK object) with:
- `autosave_source: Option<glib::SourceId>` for the pending debounce timer;
- `save_error: Option<String>` for the banner state;
- a baseline body/title snapshot alongside the existing loaded `Note` and `draft` flag.

On editor buffer changes, recompute whether body or title differs from the baseline. If unchanged, cancel the timer and clear pending state; if changed, schedule a single 500 ms `glib::timeout_add_local_once` that calls the shared save path. Starting a new debounce cancels the previous `SourceId`. Programmatic editor/title updates set a transient loading guard just like `transient.loading_note` today.

The shared save path:
1. Reads the current body and title from the widgets.
2. If the page is an unmodified implicit draft, does nothing.
3. Writes through `note::save_new_note` for a first save or `note::save_note` for an existing file, refreshing `updated`, preserving metadata, and updating the in-memory baseline only after success.
4. On success clears `save_error`; on failure records the error and shows the page banner without advancing the baseline. `Note::save_note` will compute the updated timestamp on a copy or restore it on failure so the in-memory note never claims a timestamp that is not on disk.

A `flush_pending_changes() -> bool` method cancels the timer, commits any committed-or-pending title edit when needed, and performs the body save synchronously. Every operation that previously consulted `modified` and deferred through `PendingAction` instead calls this gate and proceeds only on `true`:
- page opening and history navigation,
- notebook prompt/open/new,
- new note/folder, rename/move/delete, journal actions, tasks switch,
- preview link navigation,
- window close request.

If the gate returns `false`, the operation is abandoned and the current page stays open with the save-error banner and Retry action. `Ctrl+S` remains bound to `win.save-note` as a hidden window action that calls the same flush path (no header button). The Save button, `save_button`, `save_action` sensitivity logic, `PendingAction`, `show_unsaved_dialog`, `handle_unsaved_response`, `continue_pending`, and `revert_editor_to_loaded_note` are removed.

The error banner is an `AdwBanner` at the top of the note page with the short title `Changes couldn't be saved` and a `Retry` button. Retry calls `flush_pending_changes()` again; the banner is hidden on success. Failure messages remain available as the banner's accessible description/tooltip rather than appearing in a modal dialog.

Alternative considered: keep a save button and only remove the dialog. Rejected because it still makes the user remember to save and leaves stale pending-write paths.

### 2. Inline title editing and shared page identity API

Replace `note_title_label` with a `GtkEntry` styled with the title typography class, single-line, no activation default that navigates, an accessible name `Page title`, and a placeholder derived from the page base. Keep a `committing_title` transient flag so programmatic updates do not trigger renames.

Title commit triggers (`connect_activate` on Return and focus-leave controller) call `commit_title()`:
- Trim for validation; if empty, resolve the page's placeholder base in its current parent.
- If the resulting base equals the current base and title text, no-op.
- Flush pending body changes first; if that fails, keep the old title and show the save banner.
- Call `rename_page` with the new title (empty allowed for untitled) and refresh the notebook/sidebar/history using the existing page-change remapping path. Preserve the open page selection and editor focus. On success update the loaded note, YAML title, baseline, sidebar, and window subtitle; refresh Markdown preview if needed.
- On collision or validation error, show an inline label under the title field, keep the old filename and page, keep the title field focused, and do not show a dialog or toast.

`Esc` on the title entry restores the loaded title text and clears the inline error without renaming. The inline error label is hidden when the user edits again or commits successfully.

Library-side refactor:
- Keep `slugify_title` as the single slug rule.
- Add a single `resolve_page_base(root, parent_base, title, exclude_current)` helper used by creation and rename: non-empty titles use `slugify_title`; empty titles allocate the lowest positive `unnamed-page-N` where neither `content_path` nor page folder exists, ignoring the page's own current base when renaming.
- Add a display-title helper shared by sidebar, move destinations, and the page header: non-empty YAML title wins; an empty/omitted title on an `unnamed-page-N` base displays `Unnamed Page N`; plain Markdown without front matter falls back to the file stem; implicit directory pages fall back to directory name.
- Generalize `rename_page` to accept an empty title by resolving the placeholder base and writing an empty/omitted YAML title; sidebar rename dialog can use the same behavior. Existing title-with-usable-characters behavior (`My First Note!` -> `my-first-note`) stays unchanged.
- Add `create_untitled_note(root, parent_base, now)` using the same allocator and `create_note_at_path` write path, returning the new content path. `New Note` calls it, reloads the notebook, opens the page, and focuses the title entry. No title dialog and no slash-to-folder parsing for inline titles.

### 3. Untitled serialization and display fallback

`managed_metadata` writes `title` only when `note.title` is non-empty; `parse_note` and `load_note` keep accepting missing or non-string titles with the existing fallback behavior (missing title falls back to file stem at codec level), while the UI display helper converts `unnamed-page-N` bases to `Unnamed Page N`. `Note::new`/`draft` continue working with an empty title string. `serialize_note` tests cover omitted title for empty titles and preservation of existing non-empty titles.

Placeholder numbers are per parent folder, allocated from 1 upward by checking both `<base>.md` and `<base>/` with symlink-safe metadata checks. Deleting a page makes its number free again; creating a new untitled page reuses the lowest free number.

### 4. Page properties and tag metadata

Add a small `src/app/properties.rs` submodule reached from a new `win.properties` action, the secondary page menu item `Properties` (no ellipsis), and every sidebar page-row context menu `Properties` item (no ellipsis). The note secondary menu becomes `Move…`, `Properties`, `Delete` in that order; the sidebar context menu becomes `New Note in Folder`, `Rename…`, `Move…`, `Properties`, `Delete`. `Rename…` remains only in the sidebar context menu and `New Note in Folder` loses its ellipsis.

Model the dialog around a `PropertiesTarget` carrying the target page's content path, loaded or open `Note`, draft state, and whether it is the currently open page. The header action targets the open page after flushing; a sidebar context action flushes pending open-page edits and then loads the clicked page from disk (or creates an implicit directory-page draft target) without changing `selected_note`, editor content, history, or view mode. The properties dialog is an `AdwDialog` with a header bar `Properties` and a `Close` button, sized like the existing action dialogs, containing a boxed list:
- A `Tags` token editor row: chips with labels and an icon-only remove button per chip, plus an entry for adding a tag on Return or comma; duplicate/empty tags are ignored; chips and remove buttons have accessible labels and keyboard focus order. This follows the HIG tagged-entry convention and avoids a raw YAML editor.
- Read-only `Created` and `Updated` property rows.

Codec API in `src/note.rs` owns tag shape rules:
- `Note::tags()` returns `Some(Vec<String>)` for an absent `tags` key (empty list) or a YAML sequence whose elements are all strings; returns `None` for any other shape.
- `Note::set_tags(&mut self, tags: &[String]) -> bool` updates only the `tags` entry when the current shape is absent or a string sequence, removes the key when the list is empty, and refuses to modify unexpected shapes.
- The dialog disables tag editing and shows an explanatory read-only state when `tags()` returns `None`, preserving the file bytes.

Before opening properties, the shell flushes pending body/title changes on the open page. Tag add/remove commits update the target note's metadata and persist immediately through the atomic save path for that target path (updating `updated`, preserving body/title and unknown fields). When the target is the open page, success updates open-page state and failure also records the page error banner; when the target is another page, the open editor and selection stay untouched and failures appear inline in the dialog. Closing the dialog returns focus to the inline title field for the open-page entry point or to the originating sidebar row for a context-menu target.

### 5. Sidebar, move destinations, and dialogs

Sidebar row labels use the shared display-title helper, so untitled pages show `Unnamed Page N` and updates after inline rename immediately. Move destination rows and the sidebar rename dialog use the same helper and current-title resolution. `New Note in Folder` invokes the untitled creation path directly without a dialog. `New Folder…`, sidebar `Rename…`, and `Move…` retain the existing HIG action dialog shell and inline validation; the inline title collision message reuses the same `NoteManagementError` mapping through a small title-field error helper.

## Risks / Trade-offs

- **Title focus loss during unrelated clicks can commit a rename** -> commit returns a validation error and keeps the old file if the target collides; only explicit changed text triggers rename, and Esc restores. Navigation requests flush and may abort on save failure rather than losing text.
- **Autosave timer racing rename or page switch** -> every flush cancels the single timer source, and all disk-mutating actions run on the GTK main thread before continuing; stale timer callbacks check the current page/generation and are ignored.
- **Rename page body overwrite while body is dirty** -> commit title flushes the body first and aborts title rename if the body flush fails; rename uses the saved note on disk.
- **Frequent `updated` timestamp churn while typing** -> debounce 500 ms and only write when body/title differs from baseline; reverting edits before debounce writes nothing.
- **Failed first save leaves partial file** -> reuse atomic temp-file writes and `save_new_note` exclusive creation; banner Retry preserves in-memory content and never creates partial files.
- **Closing window with failed flush could lose edits** -> close request stops propagation and keeps the window open with the error banner until retry succeeds or edits are resolved.
- **Unexpected `tags` YAML shape could be corrupted by editing** -> codec refuses mutation for non-sequence or non-string tags and the dialog shows the read-only state.
- **Context-menu properties on a non-open page could overwrite the open editor** -> properties persistence targets the clicked page's content path and only refreshes open-page state when the target matches `selected_note`; tests/manual checks confirm the open editor, selection, and history stay unchanged.
- **Tagging an implicit directory page from the context menu creates a file** -> this is an explicit edit through the shared first-save path; empty implicit pages remain file-less until a property or body edit is saved.
- **Existing plain notes using `note` fallback slug** -> keep `slugify_title`'s punctuation-only fallback for non-empty titles; only empty titles use `unnamed-page-N`, so existing files are not renamed on read.
- **Slash-separated New Note creation is removed** -> users can create nested folders with `New Folder…` and then `New Note in Folder`; this simplifies inline title identity and avoids path separators in a page title field.

## Migration Plan

No on-disk migration is required. Existing `.md` files stay readable; untitled pages are ordinary Markdown files whose front matter omits `title`. Removing explicit save state does not rewrite existing notes until an edit occurs. Rollback is a code revert; new untitled pages remain readable by the previous code as plain Markdown using file-stem fallback, and tag lists remain ordinary unknown YAML preserved by the old codec.
