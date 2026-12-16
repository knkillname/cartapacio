# Tasks

## 1. Theme and Preference Core

- [x] 1.1 Add `ReadingTheme` with `Colorblind-safe`, `Monokai`, `Dracula`, `GitHub Light`, and `GitHub Dark` theme specs and extend `ReadPalette::derive_with_theme` with separate code-block surface/ink, contrast enforcement, and high-contrast flattening; verify theme tests cover contrast, distinct themes, and high-contrast behavior.
- [x] 1.2 Add `Appearance`, `ReadingTheme`, and `AppPreferences` persistence in `preferences.conf` while preserving legacy load/save APIs; verify tests cover defaults, round-trip persistence, legacy files, malformed values, and atomic writes.
- [x] 1.3 Add the IDLE Classic-based light reading theme with its persisted identifier, Preferences label, IDLE palette anchors, contrast and distinct-token tests, and documentation entries without altering existing theme behavior.

## 2. Preferences UI and Live Application

- [x] 2.1 Apply the persisted app appearance via `AdwStyleManager` at startup and add accessible Style and Color Theme combo rows to Preferences; verify the selected values apply and persist immediately without modifying notebook files.
- [x] 2.2 Pass the selected reading theme through `ReadViewStyle::resolve` to the Read-view palette and code-block tags while keeping app chrome and Edit view unchanged; verify tag mapping and live rerender paths compile and pass tests.

## 3. Documentation and Refactoring

- [x] 3.1 Update `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/reading-and-editing.md`, and `docs/development/manual-ui-verification.md` with appearance options, Markdown-only reading themes, contrast/high-contrast behavior, and verification steps; refresh front-matter `updated` timestamps and verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.
- [x] 3.2 Refactor the changed theme derivation, preference storage, and Preferences dialog helpers without altering specified behavior, then verify with the full strict checks: `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.
