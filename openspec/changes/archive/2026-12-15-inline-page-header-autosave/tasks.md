# Tasks

## 1. Note codec: untitled serialization and tags

- [x] 1.1 Update `src/note.rs` so serialization omits `title` when it is empty, parsing/loading keeps file-stem fallback behavior, and `save_note` updates the timestamp without mutating the in-memory note on write failure; add unit tests for empty-title omission, non-empty title preservation, and failed-save atomicity and verify with `cargo test note`.
- [x] 1.2 Add documented `Note::tags()` and `Note::set_tags()` codec helpers recognizing a string sequence while refusing unexpected `tags` shapes, with unit tests covering absent tags, string lists, empty-list removal, scalar/mapping preservation, and doctest examples; verify with `cargo test` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`.
- [x] 1.3 Update the README note-format section to document omitted empty `title` and editable string `tags` metadata, and verify the documented examples match the codec tests.

## 2. Page identity and untitled naming

- [x] 2.1 Add one documented shared display-title helper and placeholder allocator in `src/notebook.rs` (lowest free positive `unnamed-page-N` per parent, checking both `.md` and folder, ignoring the renamed page's own base), with doctests and unit tests for first/next/lowest-free allocation, collision avoidance, and `Unnamed Page N` display; verify with `cargo test`.
- [x] 2.2 Add `create_untitled_note` and generalize `rename_page` to accept an empty title by resolving the placeholder base and writing an empty/omitted YAML title through the shared allocator; add unit tests for untitled creation, clearing a title, rename collisions, subpage preservation, link rewriting, and unknown-metadata preservation; verify with `cargo test`.
- [x] 2.3 Update sidebar rows, move destination rows, and the sidebar rename dialog to use the shared display-title and current-title helpers so untitled and empty-title pages display consistently; verify sidebar/notebook unit tests and inspect the affected labels in `GSK_RENDERER=cairo cargo run`.

## 3. Autosave and removal of explicit saving

- [x] 3.1 Add the shell autosave state and debounced save path (single cancelable timer, baseline body/title comparison, synchronous flush on demand, save-failure state) and update `save_note` callers to use the shared page-save path; verify by editing rapidly in `GSK_RENDERER=cairo cargo run` and observing one write after the debounce, plus `cargo test`.
- [x] 3.2 Remove the Save header button, `save-note` UI control visibility, `PendingAction`, and Save / Discard / Cancel dialog code; replace every navigation/mutation/close guard with a flush gate, keep `Ctrl+S` as a hidden flush action, and add the persistent `AdwBanner` with Retry for save failures; verify that page switching, history, tasks, notebook actions, journal actions, context actions, and window close flush or stay open with the banner on failure in `GSK_RENDERER=cairo cargo run`.
- [x] 3.3 Make `New Note` and `New Note in Folder` immediately create and open the next untitled page, focus its title field, remove the New Note dialog and ellipses, and update related sidebar/context menu code and README editing documentation; verify with `GSK_RENDERER=cairo cargo run` and `cargo test`.

## 4. Inline editable page title

- [x] 4.1 Replace the read-only page title label with the styled single-line title entry, load/display titles and placeholders from the shared helper, update window subtitle and sidebar after commits, and implement commit on Return/focus loss, `Esc` restore, inline collision error below the field, and transient guards for programmatic updates; verify all paths in `GSK_RENDERER=cairo cargo run`, including collision, clearing a title, implicit pages, and renamed subpages, plus `cargo test`.
- [x] 4.2 Update README page-editing documentation for inline title editing, filename linking, and placeholder pages; verify the described behavior matches the UI in `GSK_RENDERER=cairo cargo run`.

## 5. Page properties and tag editing

- [x] 5.1 Add `src/app/properties.rs` and the `Properties` secondary-menu action/dialog with a keyboard-accessible tag token editor, add/remove tag behavior, inline save-failure feedback, and read-only `Created` / `Updated` property rows using the codec tag API; add library-level tests for tag persistence and verify dialog behavior, keyboard/token accessibility, unexpected-tag read-only state, and high-contrast/large-text rendering in `GSK_RENDERER=cairo cargo run`.
- [x] 5.2 Flush pending edits before opening properties, persist tag changes through the shared save path, keep the dialog and page consistent on failure, and return focus on close; verify manual add/remove/persist/reopen flows and `cargo test`.
- [x] 5.3 Update README metadata documentation with the Properties dialog and tags behavior, and verify the documented steps match the UI.
- [x] 5.4 Generalize the properties dialog and tag persistence in `src/app/properties.rs` to operate on a target page (content path, loaded note, draft state, open-page flag) so non-open sidebar targets open and save without changing the open editor, selection, or history, with focus returning to the originating title field or sidebar row; verify with manual context-menu flows and `cargo test`.
- [x] 5.5 Add `Properties` to the sidebar page context menu in `src/app/manage.rs`, flush pending open-page edits before opening it, refresh notebook/sidebar after non-open target saves, and verify clicked-page targeting, implicit directory pages, pending-edit flush, and keyboard context-menu operation in `GSK_RENDERER=cairo cargo run`.
- [x] 5.6 Update README page-management/metadata docs for sidebar context-menu Properties behavior, and verify the documented steps match the UI.

## 6. Integration verification and refactoring

- [x] 6.1 Walk through all new and modified spec scenarios in `GSK_RENDERER=cairo cargo run`, including autosave debounce/flush, save-failure banner and Retry, untitled numbering across folders, inline title commit/Esc/collision, properties tags, sidebar/menu labels, keyboard-only use, focus order, accessible names, high contrast, and large text; confirm no Save button or unsaved-changes dialog remains.
- [x] 6.2 Refactor the code changed by this change to remove duplication and simplify autosave/title/properties flow without altering specified behavior, and verify with `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`, all exiting 0.

## Workflow follow-up

- Archive the change after review and verification are complete.
- Revalidate the archived specs with `openspec validate --all --strict`.
