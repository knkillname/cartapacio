# Tasks

## 1. Persist the Contents panel state

- [x] 1.1 Add `toc_open` (default `true`) to `AppState` in `src/storage/state.rs`, serialize it in `state.conf`, parse it strictly, and update the module documentation; verify with unit tests covering default state, save/load round trips, missing-key compatibility with existing files, and malformed boolean fallback
- [x] 1.2 Extend the state storage tests to confirm an existing `state.conf` without `toc_open` loads as visible and an explicit `toc_open=false` survives a save/load cycle; verify with `cargo test storage::state`

## 2. Wire persistence and HIG shortcuts into the shell

- [x] 2.1 Restore `TocPanelState.open` from the loaded `AppState.toc_open` when the shell state is built and add a unit test proving the persisted boolean maps to the initial panel state; verify with `cargo test app::tests`
- [x] 2.2 Centralize user visibility changes in one shell helper that updates `toc_state.open`, calls `sync_controls()`, and calls `save_state()`, and make `ShellUi::save_state` include `toc_open`; verify with `cargo test` and a host run where toggling the header control updates `state.conf` before exit
- [x] 2.3 Add the `F9` window action and accelerator for the Contents utility pane, enable it only when the header toggle is available, and update the toggle tooltip to include `F9`; verify with unit tests for availability and a host run checking `F9` from Read and editor focus and no effect in Edit view, headingless pages, Tasks view, or disabled capability
- [x] 2.4 Split the compact breakpoints so the left sidebar collapses at `720sp` while the Contents overlay collapses at `900sp`, and add/adjust unit tests for the breakpoint thresholds; verify with a host run at widths above `900sp`, between `721sp` and `900sp`, and at `720sp` or below
- [x] 2.5 Add the application-level `Ctrl+Q` quit action and accelerator that closes the primary window through the normal close path so pending edits flush and state saves, keeping the window open with the save-failure banner when flushing fails; verify with `cargo test` and a host run with pending edits and a failed flush
- [x] 2.6 Add the `Ctrl+W` window-close action and accelerator through the same close-request guard; verify with a host run confirming pending edits flush, state saves, and failed flush keeps the window open
- [x] 2.7 Bind `Alt+Return` to the existing Properties action only when the Page Menu is available, preserving open-page targeting in Read and Edit and making it a no-op in Tasks or without an open page; verify with unit tests where practical and a host run from Read, Edit, Tasks, and the empty placeholder
- [x] 2.8 Confirm Edit view, pages without headings, the Tasks view, and a disabled `toc` capability only change derived visibility without mutating `toc_state.open` or saving state outside an explicit user toggle; verify with the toggle/panel visibility unit tests and a host check that restoring the previous condition keeps the stored visibility
- [x] 2.9 Remove the duplicate `Open Notebook` button from the content header while keeping Main Menu, `Ctrl+O`, and placeholder actions, store the `New Page` header button on `ShellUi` and hide it when no notebook is open, and keep the existing contextual visibility of Back/Forward, Page Menu, Tasks, Contents, and Edit/Done; verify with unit tests for visibility helpers and a host run through no-notebook, empty-notebook, note Read/Edit, and Tasks states
- [x] 2.10 Group the remaining header controls with `spacer`-class separators between navigation, creation, page, view, and mode groups, syncing separator visibility with adjacent groups and marking separators presentational; verify with unit tests for separator/group visibility logic and a host check that no orphan separator appears in placeholder, no-history, Edit, or Tasks states

## 3. Add access keys and normalize interface writing

- [x] 3.1 Add unique per-surface access keys to labelled dialog/preference buttons, switches, dropdowns, and fields using libadwaita/GTK mnemonic support, keeping menu underscores and explicit accessible names free of mnemonic markers; verify with unit tests for menu label mnemonics and keyboard host checks pressing `Alt` plus mnemonics across Preferences, Notebook Settings, Properties, page dialogs, and the primary/page menus
- [x] 3.2 Normalize visible strings to HIG writing conventions: use typographic apostrophes (`’`) in UI labels and messages, keep ellipses only on labels requiring further input, rename `Notebook Settings…` to `Notebook Settings` and `Today's Journal` to `Today’s Journal`, and remove trailing periods from headings, descriptions, and single-sentence messages; update exact-string unit tests, docs checks, and affected specs, then verify with `cargo test` and a grep check for stale `Notebook Settings…`/`Today's Journal` UI references

## 4. Documentation

- [x] 4.1 Update `docs/user-guide/table-of-contents.md`, `docs/user-guide/notebooks.md`, `docs/user-guide/reading-and-editing.md`, `docs/user-guide/managing-pages.md`, `docs/user-guide/journal.md`, `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/tasks.md`, and `docs/development/manual-ui-verification.md` to document app-wide persisted panel visibility in `state.conf` (`toc_open`, default visible), `F9`, the independent `900sp` Contents overlay and `720sp` sidebar breakpoints, `Ctrl+Q`/`Ctrl+W`/`Alt+Return`, access keys, HIG writing conventions, the renamed `Notebook Settings`/`Today’s Journal` labels, the reduced contextual header (no duplicate Open Notebook, New Page hidden without a notebook, grouped with spacers), and the deliberate automatic non-draggable widths and maximum Read/Edit widths; refresh `updated` timestamps and relative links, and verify with `cargo test docs_cartapacio`

## 5. Refactoring

- [x] 5.1 Refactor the changed state persistence, shortcut actions, mnemonic/label wiring, and breakpoint code for clarity and remove duplication without altering behavior, then verify with `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`

## Workflow follow-up

- Archive the change after implementation and review are complete.
