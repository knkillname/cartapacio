# Tasks

## 1. Notebook workspace, persistence, and HIG shell

- [x] 1.1 Write failing unit tests and implement `src/lib.rs` with public `notebook` and `state` modules; implement `src/notebook.rs` folder scanning with nested sections, `.md` discovery, hidden/symlink filtering, deterministic sorting, and new-notebook note detection; cover every scenario in `specs/notebook-workspace/spec.md` with temporary-folder tests and `cargo test`.
- [x] 1.2 Write failing unit tests and implement `src/state.rs` for loading and saving the last notebook path, window size, and maximized state in a local user-state file, using a runtime-provided path; verify persistence and malformed/missing-file fallbacks with `cargo test`.
- [x] 1.3 Implement `src/app.rs` with the HIG-compliant shell: resizable `AdwApplicationWindow` usable at 1024×600, `AdwToolbarView`/`AdwHeaderBar`, `AdwNavigationSplitView` sidebar navigation, `AdwToastOverlay`, folder chooser for Open/New Notebook with new-notebook rejection, bundled illustration on the no-notebook placeholder, symbolic empty-notebook placeholder, `AdwAboutDialog`, and a primary menu above the sidebar list labeled `Main Menu` with `Open Notebook…`, `New Notebook…`, and `About Cartapacio`; replace the placeholder entry point in `src/main.rs`.
- [x] 1.4 Wire `Ctrl+O` for Open Notebook, header bar tooltips and accessible names, HIG capitalization/ellipsis copy, keyboard-only focus order, non-critical open errors and missing-last-notebook feedback as toasts, and startup/restore/shutdown persistence of the last notebook and window size/maximized state; verify `cargo build` succeeds and `GSK_RENDERER=cairo cargo run` covers nested and empty folders, creating a notebook, the primary menu, About dialog, `Ctrl+O`, keyboard-only navigation, high-contrast/large-text modes, reloading the last notebook, and an unreadable-folder toast keeping previous state intact.
- [x] 1.5 Document opening/creating notebooks, the notebook folder structure, primary menu locations, `Ctrl+O`, and last-notebook/window-size restoration in `README.md`; verify the documented behavior matches the tests and running interface.

## 2. Verification

- [x] 2.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [x] 2.2 Smoke-test the shell in a graphical session with `GSK_RENDERER=cairo cargo run`: open a nested sample notebook, create a notebook from a new/empty folder, verify rejection of a folder with notes, inspect the sidebar, placeholder pages, primary menu, About dialog, `Ctrl+O`, toast feedback, sidebar collapse at narrow width, high-contrast/large-text rendering, keyboard-only operation, and last-notebook/window-size restoration.

## 3. Refactoring

- [x] 3.1 Refactor the notebook scanner, state handling, shell state, and sidebar row building to remove duplication and simplify the snapshot model without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
