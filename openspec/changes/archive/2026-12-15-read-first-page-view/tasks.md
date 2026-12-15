# Tasks

## 1. Read-first mode model and navigation

- [x] 1.1 Replace the shell `ViewMode` variants with `Read` and `Edit` and centralize switching helpers that show the matching editor-stack child and update shell state; verify `cargo test` passes and startup/notebook reset/selection clear leave the shell in Read.
- [x] 1.2 Render existing `.md` pages from the editor buffer when opened and show Read by default; keep implicit directory drafts in Edit; verify opening a readable note shows rendered Markdown with a static title heading while opening an implicit folder opens the empty Edit draft.
- [x] 1.3 Add explicit initial-mode handling for creation flows: `New Note` opens Edit with title focus, new folders keep their implicit draft in Edit, and journal opening uses `JournalOpen.created` to open created entries in Edit and existing entries in Read; verify each flow manually and keep journal tests passing.
- [x] 1.4 Preserve the active Read/Edit mode when the open page is renamed or moved in place, while resetting to Read when navigating to another existing page; verify rename and move from both Read and Edit stay in the same mode and sidebar/link navigation lands in Read.

## 2. Edit/Done controls, Read surface, and flush behavior

- [x] 2.1 Build a visible labelled header button with pencil + `Edit` in Read and check + `Done` in Edit, using `AdwButtonContent`, header-capitalized tooltips, and accessible names; add `object-select-symbolic` to required icon checks and bind `win.edit-page` to `Ctrl+E`; verify `cargo build` and inspect tooltips/accessible names with keyboard focus.
- [x] 2.2 Add the static Read title heading alongside the Edit title entry, hide the title entry and validation label in Read, and keep display-title fallback/rename updates synchronized with the heading; verify YAML, plain, implicit, and untitled pages show the correct heading and that title editing works only in Edit.
- [x] 2.3 Make Done and `Ctrl+E` flush pending changes before showing Read, keep Edit open with the existing save-failure banner when flushing fails, render the current buffer on success, and give the Read surface the accessible name `Page content` with focus moved appropriately; verify both successful flush and an unwritable-page failure preserve content and mode rules.
- [x] 2.4 Make post-Properties focus mode-aware so closing the dialog focuses the title entry in Edit and a visible Read control in Read; verify keyboard-only close returns focus to a visible control from both modes.

## 3. Links, journal behavior, and documentation

- [x] 3.1 Verify Read view retains selectable text, keyboard scrolling, link underline/tooltip/click/Return activation, and that internal links to implicit directory pages open them in Edit; fix any assumptions broken by the mode switch and run `cargo test`.
- [x] 3.2 Update user-facing documentation and code overview comments that still describe a Markdown preview toggle so they describe Read by default and Edit as a secondary mode; verify `rg -n "preview toggle|Preview Markdown|Edit Markdown" README.md src` reports only intentional renderer names or no stale UI copy.
- [x] 3.3 Update the shell module overview and relevant submodule docs to describe Read/Edit mode ownership, the flush-on-Done invariant, and title visibility rules; verify `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` succeeds.

## 4. Integration checks and refactoring

- [x] 4.1 Run the full strict check set (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify every command exits 0.
- [x] 4.2 Visually verify `GSK_RENDERER=cairo cargo run` on the host desktop (or available container display) at 1024×600 and a narrower width: Read opens by default, Edit/Done labels and tooltips are readable, `Ctrl+E` toggles, title editing is Edit-only, links navigate to Read, created versus existing journal entries follow mode rules, move/rename preserve mode, and large text/high contrast remain readable.
- [x] 4.3 Refactor the shell code changed by this change to remove duplicated mode-switch/title-sync logic and simplify the Read/Edit flow without altering specified behavior, verified by re-running the full strict checks from task 4.1.

## Workflow follow-up

- Archive the completed `inline-page-header-autosave` change before archiving this change so the `Edit page title inline` requirement exists in the main `note-editor` spec when this delta applies.
- Archive this change after review and verification, then confirm the resulting main specs and archived change are valid with `openspec validate --all --strict`.
