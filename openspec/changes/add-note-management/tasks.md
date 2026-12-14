# Tasks

Prerequisites: apply `build-notebook-shell`, `add-note-format`, and `add-note-editor` first.

## 1. Note management core

- [ ] 1.1 Implement slug filename derivation, path containment, collision validation, create/rename/move/delete operations, and deleted-note snapshot/restore in `src/notebook.rs` using the note codec and atomic save path, returning old and new relative paths; verify unit tests using temporary folders cover every scenario in `specs/note-management/spec.md` including undo restoration and conflict failure, and pass with `cargo test`.
- [ ] 1.2 Document note creation, rename, move, delete-with-undo behavior, slug filename rules, collision handling, and dialog/undo limitations in `README.md`; verify the documented behavior matches the unit-tested operations.

## 2. Management interface

- [ ] 2.1 Add the leading header bar New Note action (`Ctrl+N`, accessible name and header-capitalized tooltip `New Note…`) and trailing secondary Note Menu button with `Rename…`, `Move…`, and `Delete`; implement HIG modal action dialogs with heading, Cancel before the affirmative button, specific affirmative labels, initial focus, Esc cancel, Return confirm, boxed folder selection for Move, and inline validation errors; verify create, rename, move, collision errors, cancel, and keyboard behavior with `GSK_RENDERER=cairo cargo run` and inspect files on disk.
- [ ] 2.2 Implement undoable Delete through the window-level toast with `Undo`, restore conflict/error toast handling, sidebar/editor refresh, and unsaved-guard reuse; verify delete, undo, expired/dismissed toast, restore conflict, and unsaved-guard flows in `GSK_RENDERER=cairo cargo run` and confirm files on disk match each state.
- [ ] 2.3 Update README usage notes for note management actions, menu placement, dialogs, `Ctrl+N`, ellipsis/capitalization conventions, and delete undo; verify the documented steps match the running interface.
- [ ] 2.4 Verify all management scenarios in a graphical session with `GSK_RENDERER=cairo cargo run`: create in root and section, reject collisions inline, rename with preserved metadata, move across nested folders, delete/undo/conflict, keyboard-only operation, single-click activation, high-contrast/large-text readability, and accessible names/tooltips.

## 3. Verification

- [ ] 3.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [ ] 3.2 Smoke-test the complete HIG notebook core in a graphical session with `GSK_RENDERER=cairo cargo run`: open a notebook, create, edit, preview, save, rename, move, delete, and undo while confirming sidebar, editor, dialogs, toasts, and files on disk remain consistent with the specs.

## 4. Refactoring

- [ ] 4.1 Refactor note mutation operations, slug/path validation, restore handling, and management dialog/toast wiring to remove duplication and simplify error mapping without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
