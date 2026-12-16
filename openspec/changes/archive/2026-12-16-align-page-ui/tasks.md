# Tasks

## 1. Remove folder creation from the shell

- [x] 1.1 Remove `New Folder…` from the main menu and delete the `win.new-folder` action, `new_folder_action` field, and folder creation dialog/handlers in `src/app.rs` and `src/app/manage.rs`; verify `New Page` and `New Subpage` remain the only creation controls.
- [x] 1.2 Update `src/app/manage.rs` imports and remove folder-specific validation/toast helpers without changing page rename, move, delete, or undo behavior; verify `cargo test` and `cargo clippy --all-targets --all-features -- -D warnings` pass.

## 2. Page-first UI copy and placeholders

- [x] 2.1 Rename user-facing shell labels, menus, dialogs, errors, and toasts to page terminology in `src/app.rs`, `src/app/manage.rs`, and `src/app/tasks_ui.rs`; verify no legacy `New Folder`, `Note Menu`, `Rename Note`, `Move Note`, `Note deleted`, or `New Note` strings remain in the UI.
- [x] 2.2 Add the `New Page` action to the empty-notebook placeholder and update no-notebook/empty-notebook/About guidance in `src/app.rs`; verify the action uses the existing `win.new-note` window action.
- [x] 2.3 Update `README.md` usage sections for page-first labels, removal of `New Folder…`, and the empty-notebook `New Page` action; verify documentation matches the shell.

## 3. OpenSpec and verification

- [x] 3.1 Update the `notebook-interface`, `note-management`, and `note-editor` delta specs and archive the change into the main specs; verify `openspec validate --all --strict` passes.
- [x] 3.2 Run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.

## 4. Refactoring

- [x] 4.1 Refactor the changed shell code to remove any dead folder-creation fields/imports and keep page-first labels centralized where practical without changing behavior, then re-run the strict verification gate and verify all commands exit 0.
