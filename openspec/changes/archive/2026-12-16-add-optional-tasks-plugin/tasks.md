# Tasks

## 1. Shell plugin registry

- [x] 1.1 Add a UI-independent `src/plugins.rs` module with `ShellPlugin`, `ShellPluginDescriptor`, the static `SHELL_PLUGINS` registry, validation, and the `tasks-explorer` descriptor enabled by default; export it from `src/lib.rs` with rustdoc documentation and a runnable example, and verify `cargo test plugins` plus `cargo test --doc` pass.
- [x] 1.2 Add unit tests covering registry validation (invalid and duplicate identifiers, empty metadata, unavailable reason), default-enabled `tasks-explorer` metadata, and ignoring unknown plugin identifiers; verify they pass with `cargo test`.

## 2. Enabled-by-default Markdown capabilities

- [x] 2.1 Change `default_enabled` to `true` for the `toc`, `math`, `mermaid`, and `page-information` capability descriptors and update their descriptor tests to assert defaults are enabled; verify `cargo test capabilities` passes.
- [x] 2.2 Verify fresh and malformed preferences resolve every registered Markdown capability and `tasks-explorer` as enabled, while explicit saved `false` values remain disabled across reload; add or update preference/capability tests and confirm they pass with `cargo test`.

## 3. Shared preferences and generated UI

- [x] 3.1 Extend `RequestedPreferences` and `src/preferences.rs` so persisted preferences include known shell plugin identifiers alongside Markdown capabilities while preserving version 1 format, atomic writes, malformed-file fallback, and ignoring unknown identifiers; verify with preference round-trip/fallback tests and rustdoc examples.
- [x] 3.2 Resolve active shell plugins through a `ShellPluginSet`/equivalent feature-set query and add immediate application when plugin preferences change, keeping Markdown capability resolution separate; verify with unit tests for requested/enabled/disabled/unavailable states.
- [x] 3.3 Add a generated Plugins group to the Preferences dialog with accessible switch rows for registered shell plugins, including availability reasons and keyboard focus behavior, and confirm default-enabled rows start on; verify existing preference tests and manual GTK inspection.

## 4. Gate the Tasks explorer

- [x] 4.1 Wire the resolved shell plugin state into `ShellState` and make the header Tasks toggle visible and sensitive only when a notebook is open and `tasks-explorer` is enabled, preventing shortcuts or actions from opening the Tasks view while disabled; verify with shell-state/UI helper tests and by checking toggle visibility behavior.
- [x] 4.2 Handle disabling `tasks-explorer` while the Tasks view is active by leaving the Tasks view, restoring the note or placeholder, clearing pending-task transient state, and hiding the toggle without touching note files; verify with tests covering the transition and by confirming Markdown task checkbox rendering still works while disabled.
- [x] 4.3 Update `README.md` to document the static compile-time plugin model, the enabled-by-default defaults for all existing Markdown capabilities and the tasks explorer, Preferences opt-out behavior, and that task-list Markdown rendering remains baseline; verify the documented steps match the implementation and `openspec validate --all --strict` passes.

## 5. Refactor and verify

- [x] 5.1 Refactor the changed registry, preference, capability-default, and shell integration code to remove duplication and simplify control flow without altering specified behavior, then verify with `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.
