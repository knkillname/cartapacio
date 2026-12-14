# Tasks

Prerequisites: apply `build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management` first.

## 1. Task parsing and core behavior

- [ ] 1.1 Extend the shared Markdown parser configuration with GFM task list support and implement task extraction in `src/tasks.rs` with marker byte ranges, checked state, and same-line task text; verify unit tests cover pending/done tasks, plain list items, fenced code block exclusion, and strict Markdown non-link behavior, and pass with `cargo test`.
- [ ] 1.2 Implement pending-task aggregation across notes and byte-preserving task completion through the normal note save path; verify unit tests with temporary notebooks cover multiple notes, title association, marker replacement, preserved unrelated content and unknown metadata, refreshed `updated` timestamp, missing note, and unwritable note errors, and pass with `cargo test`.
- [ ] 1.3 Document Markdown task syntax, the Tasks view workflow, single-line task text limitation, and accessible controls in `README.md`; verify the documented examples match the unit-tested task parser.

## 2. HIG Tasks view and preview

- [ ] 2.1 Add the header bar Tasks toggle with accessible name and tooltip `Tasks`, visible pressed state, and content-area `GtkListView` of pending tasks using body text, dim caption source title, comfortable maximum width, single-click/Return row activation through the existing open-note flow and unsaved-changes guard, and a symbolic `AdwStatusPage` empty placeholder with `No Pending Tasks` heading and guidance; verify with `GSK_RENDERER=cairo cargo run` using a sample notebook with pending and done tasks across several notes.
- [ ] 2.2 Add accessible task checkboxes with labels including task text and completion effect, wire toggling to complete the task and refresh the list, and report write/read failures with short toasts while keeping the task on failure; verify single-click and keyboard-only operation, accessible names, toast feedback, and disk state in `GSK_RENDERER=cairo cargo run`.
- [ ] 2.3 Render task list items in preview with distinct checkbox shapes for checked/unchecked without relying on color alone while keeping raw Markdown in the editor; verify with `cargo test` for parser behavior and with `GSK_RENDERER=cairo cargo run` toggling editor and preview on notes containing tasks and fenced task examples, including high-contrast and large-text modes.
- [ ] 2.4 Verify the Tasks view refreshes after editing, creating, deleting, renaming, and moving notes in `GSK_RENDERER=cairo cargo run`, and update README usage notes to match the running interface and HIG copy conventions.

## 3. Verification

- [ ] 3.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [ ] 3.2 Smoke-test the task workflow in a graphical session with `GSK_RENDERER=cairo cargo run`: open the Tasks view, navigate to a task's source note, complete a task and confirm the file updates, trigger a failure toast, verify the empty placeholder, check keyboard-only and single-click use, high-contrast/large-text readability, and accessible names/tooltips.

## 4. Refactoring

- [ ] 4.1 Refactor task parsing, aggregation, completion, list-view row building, and view wiring to remove duplication and simplify marker handling without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
