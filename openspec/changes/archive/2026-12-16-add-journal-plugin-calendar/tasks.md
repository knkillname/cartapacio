# Tasks

## 1. Journal plugin core and calendar helpers

- [x] 1.1 Add `src/plugins/journal/mod.rs` with `JOURNAL_ID`, `JournalPlugin`, and an available default-enabled descriptor labeled `Journal`, then register and re-export it in `src/plugins/mod.rs`; verify the registry validation test passes and `descriptor_for(JOURNAL_ID)` returns the plugin.
- [x] 1.2 Add `src/plugins/journal/calendar.rs` with `month_grid` and `entry_days` built on `journal_relative_path_in` and regular non-symlink file checks; unit-test Monday-start grid alignment, leap days, year rollover, configured journal folders, missing folders returning no entries, and non-regular or symlinked paths being unmarked; verify the new unit tests pass.
- [x] 1.3 Extend `src/plugins/tests.rs` for the `journal` descriptor, default active state, explicit disable, unavailable descriptor behavior, and notebook override resolution through `NotebookSettings`; verify `cargo test plugins` and notebook settings tests pass.

## 2. Sidebar journal view

- [x] 2.1 Refactor sidebar construction into a `GtkStack` holding the existing page tree and a journal calendar container, adding an accessible `Journal Calendar` toggle in the sidebar header; keep the page-tree row mapping and selection intact and verify existing sidebar/app tests plus new pure visibility helper tests pass.
- [x] 2.2 Implement the journal calendar GTK widgets under `src/app/plugins/journal/` with Previous Month and Next Month controls, a month/year heading, weekday row, and seven-column day buttons showing a non-color marker and accessible entry status; move journal actions and the date dialog into the same plugin UI directory and verify `cargo build` and pure calendar-view helper tests pass.
- [x] 2.3 Wire calendar day selection to the shared journal open flow with pending-edit flush and save/discard/cancel handling, refresh day marks after open or creation, month navigation, and notebook reloads, keep the calendar visible after selection, and show toast errors without changing the current page or leaving partial files; verify with unit tests for mark-refresh/state helpers and manual calendar checks.
- [x] 2.4 Add transient sidebar view and displayed-month state that defaults to the page tree and current local month, resets on notebook change, hides the toggle without a notebook, and preserves page selection when returning to the tree; verify pure reset/visibility tests and sidebar behavior checks pass.

## 3. Plugin-gated menu, shortcut, and activation

- [x] 3.1 Build the primary menu conditionally from resolved journal plugin state so `Today's Journal` and `Journal for Date…` appear only while active while other items keep their order; update menu item tests and verify unit tests cover both enabled and disabled menu models.
- [x] 3.2 Register or clear the `Ctrl+J` accelerator and guard journal action handlers on plugin activation, then extend `apply_shell_plugin_state` and notebook activation to reconcile menu items, accelerator, sidebar toggle visibility, and calendar-to-tree fallback when disabled; verify gating helper tests and `cargo test` pass.
- [x] 3.3 Verify notebook `[plugins] journal = false` overrides apply when a notebook opens and when the override changes in the open notebook, hiding entry points and restoring the tree without modifying note bytes; add or update tests covering this activation path and verify `cargo test` passes.

## 4. Final verification, documentation, and refactoring

- [x] 4.1 Run the full strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`) and manually verify with `GSK_RENDERER=cairo cargo run` that day marks are not color-only, day selection opens or creates entries, month navigation works, plugin toggles and notebook overrides apply immediately, keyboard/accessibility labels work, and journal failures show toasts while preserving state.
- [x] 4.2 Update `docs/user-guide/journal.md`, `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/notebooks.md`, and `docs/development/adding-a-shell-plugin.md` for the `journal` plugin, sidebar calendar view, day marks, and `[plugins] journal` override, refreshing `updated` timestamps and relative links; verify `cargo test docs_cartapacio` passes.
- [x] 4.3 Refactor the changed code to simplify menu/accelerator reconciliation, sidebar view state, and calendar helpers without altering specified behavior, keeping files within the 1000-line limit; re-run all strict checks and confirm they exit 0.
