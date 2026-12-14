# Tasks

Prerequisite: apply `build-notebook-shell` and `add-note-format` first.

## 1. Note opening and editor UI

- [ ] 1.1 Extend the application state and sidebar to enrich note titles through the note codec, open selected notes with non-color active cues and accessible selected state, and show the malformed-front-matter error placeholder without modifying the file; verify with `GSK_RENDERER=cairo cargo run` using valid, plain, and malformed notes and confirm `cargo test` still passes.
- [ ] 1.2 Implement the content stack with the Markdown source editor and accessible preview toggle, mapping the strict Markdown document model to relative-scale GTK text tags while excluding front matter and leaving CamelCase/bare URLs plain; constrain editor and preview to a comfortable maximum width in an `AdwClamp`, verify preview reflects unsaved editor text and returns to the same editor text, and verify wide-window layout, large text, and high contrast in `GSK_RENDERER=cairo cargo run`.
- [ ] 1.3 Implement Save (`Ctrl+S` and header bar action with accessible name and tooltip) through the atomic note codec, clear modified state, show a single-button error dialog while keeping the buffer, and add the HIG Save/Discard/Cancel unsaved guard with Cancel first, destructive Discard not default, Esc cancels, and Return never discards for note switches and window close; verify each response and keyboard behavior in `GSK_RENDERER=cairo cargo run` and inspect files on disk.
- [ ] 1.4 Document note opening, editing, preview toggle, saving, `Ctrl+S`, and the unsaved-changes guard in `README.md`; verify the documented steps match the running interface and HIG copy conventions.

## 2. Verification

- [ ] 2.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [ ] 2.2 Smoke-test the editor in a graphical session with `GSK_RENDERER=cairo cargo run`: open valid, plain, and malformed notes, switch sidebar selection, toggle preview with standard Markdown and CamelCase text, check wide-window width constraints, save with `Ctrl+S`, exercise Save/Discard/Cancel and Esc/Return on switch and close, trigger a save error while confirming the buffer stays intact, and verify keyboard-only operation, high-contrast/large-text readability, and accessible names/tooltips.

## 3. Refactoring

- [ ] 3.1 Refactor note opening, preview tag rendering, save handling, and unsaved-guard state to remove duplication and simplify buffer/state synchronization without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
