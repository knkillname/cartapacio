# Tasks

Prerequisites: apply `build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management` first.

## 1. Journal core

- [x] 1.1 Implement `src/journal.rs` with the shared `Journal/YYYY/MM/YYYY-MM-DD.md` path helper, date title helper, and open-or-create behavior using notebook note operations; verify unit tests cover zero-padded dates, leap day, opening existing notes unchanged, and creating missing notes with managed front matter, and pass with `cargo test`.
- [x] 1.2 Add a notebook operation for creating a note at a validated nested relative path with missing parent folders and failure cleanup; verify unit tests cover folder creation, path containment, and no partial note left on failure, and pass with `cargo test`.
- [x] 1.3 Document the journal location, open-or-create behavior, primary menu actions, `Ctrl+J`, and date dialog keyboard behavior in `README.md`; verify the documented paths and steps match the unit-tested helpers and running interface.

## 2. Journal interface

- [x] 2.1 Add `Today's Journal` (`Ctrl+J`) and `Journal for Date…` items to the primary menu above the sidebar list, and implement the HIG calendar action dialog with heading, Cancel before `Open`, initial focus on the calendar, Esc cancel, Return confirm, keyboard navigation, accessible names, and the shared journal flow with sidebar refresh and unsaved-changes guard; verify with `GSK_RENDERER=cairo cargo run` by opening today's new note, reopening it unchanged, picking another date, and exercising dialog keyboard controls.
- [x] 2.2 Report journal open/create failures with a short toast while keeping the current note open; verify with `GSK_RENDERER=cairo cargo run` using a notebook where the `Journal` path is blocked by a file and confirm no partial note is created and no modal dialog appears.
- [x] 2.3 Verify journal notes appear nested under `Journal`/year/month in the sidebar and support normal edit, preview, save, rename, move, delete, and undo actions; verify keyboard-only and single-click operation, high-contrast/large-text readability, and accessible names/tooltips in `GSK_RENDERER=cairo cargo run`.
- [x] 2.4 Update README usage notes for the journal menu actions and date dialog; verify the documented steps match the running interface and HIG copy conventions.

## 3. Verification

- [x] 3.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [x] 3.2 Smoke-test the journal in a graphical session with `GSK_RENDERER=cairo cargo run`: create and reopen today's note, open a picked date, cancel the date dialog with Esc, edit and save a journal note, trigger an unsaved-changes choice while opening a journal date, trigger a journal creation error toast, and confirm every behavior matches the journal specs.

## 4. Refactoring

- [x] 4.1 Refactor the journal module, notebook nested-note creation, menu/dialog wiring, and toast handling to remove duplication and simplify date handling without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
