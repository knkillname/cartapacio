# Tasks

## 1. Target-aware note management requests

- [x] 1.1 Refactor the note action request methods in `src/app/manage.rs` to accept an explicit target `PathBuf`, wire the existing header bar Note Menu actions to resolve the open note path, and verify existing rename, move, delete, and unsaved-guard tests still pass with `cargo test`
- [x] 1.2 Implement non-open target behavior: preserve the open editor and selection after renaming, moving, or deleting a different note while refreshing the sidebar and keeping existing undo/failure feedback, and verify it with focused manual checks and any new unit tests for extracted pure helpers when running `cargo test`
- [x] 1.3 Add a sidebar entry lookup helper that maps a row index or `SidebarEntry` to an optional note target path, reject folder rows, and verify the pure helper with unit tests using `cargo test`

## 2. Shared note menu and sidebar context menu

- [x] 2.1 Extract one shared definition for the `Rename…`, `Move…`, and `Delete` note menu items and build both the header bar Note Menu model and the sidebar context menu model from it; verify labels, order, ellipses, and header menu behavior remain unchanged with `cargo test` and `cargo build`
- [x] 2.2 Build the sidebar note row context menu with per-popover actions capturing the target note path, add secondary-click and Menu key / `Shift+F10` activation anchored to the note row, and verify pointer, keyboard, Esc, arrow-key, Return, and folder-row ignore behavior with `GSK_RENDERER=cairo cargo run`
- [x] 2.3 Update the README note-management section to mention the sidebar note context menu and keyboard shortcut, and verify the documented behavior matches the running app with `GSK_RENDERER=cairo cargo run`

## 3. Integration checks and refactoring

- [x] 3.1 Run the full strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `openspec validate --all --strict`) and manually verify the context menu on open and non-open notes, unsaved-changes guard, delete undo, rename/move refresh, high-contrast and large-text readability, and accessible labels
- [x] 3.2 Refactor the code changed by this change to simplify the sidebar context plumbing and shared note action dispatch without altering specified behavior, then verify with all strict checks from `AGENTS.md`

## 4. Folder context menu and empty-folder placeholder

- [x] 4.1 Add a sidebar folder context menu with `New Note in Folder…`, targeting that folder via a target-aware new-note request that reuses the unsaved-changes guard, and verify with `cargo test` and `cargo build`
- [x] 4.2 Show an Empty Folder placeholder with a `New Note…` action when an empty folder is selected and no note is open, while preserving open-note and Tasks content, and verify with `cargo test` and startup smoke check
- [x] 4.3 Update README usage notes for folder context creation and the Empty Folder placeholder, and verify the documented behavior matches the implementation
- [x] 4.4 Refactor the folder context-menu and empty-folder placeholder code to reuse the row popover helper and clean target handling without changing behavior, then verify with all strict checks from `AGENTS.md`
