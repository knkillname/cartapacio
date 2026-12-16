# Design

## Context

The unified page model replaced folders and notes with a single `Page` tree, but the shell kept legacy labels and a `New Folder…` command from the previous folder/note UI. `New Folder…` creates a directory-only implicit page through `create_folder` and a dedicated dialog, while `New Note` already creates pages in the current page's subpage folder or the notebook root. Keeping both creation paths re-introduces the folder-vs-note distinction in the UI even though the model is unified.

## Goals / Non-Goals

**Goals:**

- Present one page-first vocabulary across menus, placeholders, dialogs, tooltips, accessible names, and feedback.
- Remove the unused `New Folder…` command and its dialog/action wiring.
- Give the empty notebook placeholder a direct `New Page` action.
- Keep existing page creation, management, lazy draft, and undo behavior unchanged.

**Non-Goals:**

- No changes to the core `notebook` page scanner, mutation API, link rewriting, note file codec, journal, or preferences.
- No removal of the underlying `create_folder` library function, which remains available for library callers and tests.
- No redesign of the sidebar, page editor, or properties dialog layout.

## Decisions

### 1. Remove folder creation from the shell

Delete `win.new-folder`, `ShellUi::new_folder_action`, the main-menu `New Folder…` item, and the `request_new_folder` / `show_new_folder_dialog` / `after_folder_created` handlers. `New Page` remains the sole creation path in the header bar and empty-notebook placeholder; `New Subpage` creates a child page from a sidebar row. This removes a legacy UI branch and avoids a second dialog/validation path (KISS/DRY).

### 2. Page-first UI vocabulary

Use `Page` for notebook content items in all user-facing strings:

- Header action: `New Page`; page menu tooltip/accessible name: `Page Menu`.
- Sidebar context menu: `New Subpage`, `Rename…`, `Move…`, `Properties`, `Delete`.
- Dialogs: `Rename Page`, `Move Page`; title placeholder `Page Title`.
- Feedback: `Page deleted`, `Couldn't open page`, `Couldn't open previous/next page`, `Couldn't create page`, `Couldn't write the page`, `Couldn't delete page`, `Couldn't restore page`.
- Placeholders and guidance: page-oriented About text, task guidance, no-notebook description, and empty-notebook description.
- Filesystem containers remain "notebook folder" where the user is choosing a folder in the system file chooser.

Internal Rust action IDs and module names may keep `note` names to avoid a broad, behavior-neutral rename.

### 3. Empty notebook placeholder action

Reuse `win.new-note` on a suggested `New Page` button in the empty-notebook status page, matching the no-notebook placeholder's action row pattern. The existing action is already enabled once a notebook is open, so no new state or handler is needed (reuse/DRY).

## Risks / Trade-offs

- **Existing tests or docs expect `New Folder…`** -> Update README, OpenSpec specs, and any test references; the removed requirement has explicit migration to `New Page` and `/`-separated titles.
- **Library `create_folder` remains public** -> Keep it for compatibility; only the shell no longer exposes it as a main-menu command.
- **Vocabulary changes could be mistaken for behavior changes** -> Keep action targets, validation, dialogs, and undo untouched; only labels and the removal of the folder-creation command change.

## Refactoring

After implementation, re-check that no duplicated page-creation handler remains in `src/app.rs` or `src/app/manage.rs`, remove unused imports/fields, then run the strict verification commands.
