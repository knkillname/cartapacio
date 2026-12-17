# Tasks

## 1. Theme Domain

- [x] 1.1 Replace `ReadingTheme` with `ColorTheme` and add `ThemePolarity` metadata, `Automatic` default, legacy `colorblind-safe` and `idle-classic` alias parsing, and the final labels/ids including IDLE New/Dark, Solarized Light/Dark, Gruvbox Light/Dark, and One Light/Dark in `src/theme/themes.rs`; verify theme tests cover every id, label, alias, and polarity via `cargo test theme`.
- [x] 1.2 Expand named `ThemeSpec` entries with page background, page ink, inline-code, and distinct code-block surfaces, and update `ReadPalette::derive_with_theme` so Automatic preserves Adwaita-derived colorblind-safe roles while named themes resolve full contrast-checked palettes and high contrast still flattens to the active scheme; verify unit tests for contrast, page/inline/code surface separation, high-contrast flattening, and distinct named themes.
- [x] 1.3 Update `src/theme/mod.rs` exports, module rustdoc, and doctests for `ColorTheme`/polarity/full palettes; verify `cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`.

## 2. Preferences Persistence

- [x] 2.1 Remove `Appearance` from `AppPreferences`, add `ColorTheme` persistence with `PREFERENCES_VERSION = "2"` and `color-theme` serialization, and update the Preferences store API callers; verify version-2 round-trip and missing-key default tests pass.
- [x] 2.2 Implement version-1 parsing and migration in `src/storage/preferences.rs`: named `reading-theme` wins over legacy appearance, `colorblind-safe` or missing theme becomes `Automatic`, legacy appearance is ignored, `idle-classic` resolves to `IDLE New`, alias is accepted on read, and malformed values fall back safely while feature toggles survive; verify tests for every migration and malformed scenario plus existing preference tests via `cargo test storage::preferences`.
- [x] 2.3 Update preferences module rustdoc and examples to describe version 2, migration, and the fact that preferences remain outside notebooks; verify `cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`.

## 3. GTK Integration and Preferences UI

- [x] 3.1 Replace appearance mapping with color-theme polarity mapping in `src/app/style.rs`, apply the restored theme at startup in `src/app/mod.rs`, update the dark fallback background to `#1d1d20`, and pass `ColorTheme` into `ReadViewStyle::resolve`; verify mapping unit tests cover Automatic/Light/Dark and the app builds cleanly.
- [x] 3.2 Add the dynamic themed Read-view surface background in `src/app/style.rs` and apply/remove it on the Read-view text view and scrolled surface from the render path, skipping the override for Automatic and high contrast; verify visible background covers margins/empty space and math/Mermaid receive the themed `preview_context()` background without capability API changes.
- [x] 3.3 Collapse the Preferences dialog to one accessible Color Theme group and combo, remove the Appearance group and setter, and wire the new setter to persist, apply polarity, and re-render an open Read view; verify dialog helper tests and immediate light/dark switching behavior.
- [x] 3.4 Update presentation-change handling and any remaining `ReadingTheme`/`Appearance` references in `src/app/` and library exports; verify `cargo test` passes and no stale identifiers remain in `src/`.

## 4. Documentation

- [x] 4.1 Update the relevant `docs/` pages (notably `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/reading-and-editing.md`, `docs/user-guide/mermaid-diagrams.md`, `docs/user-guide/latex-math.md`, and `docs/development/manual-ui-verification.md`) to document the single Color Theme selector, Automatic system behavior, named theme polarity and full page backgrounds including IDLE New/Dark, Solarized Light/Dark, Gruvbox Light/Dark, and One Light/Dark, migration behavior, and verification steps, refreshing `updated` timestamps and relative links; verify `cargo test docs_cartapacio`.

## 5. Integration Verification

- [x] 5.1 Run the full verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and confirm all exit 0.
- [x] 5.2 Perform the updated manual UI verification when a display is available, or record the environment limitation, checking Automatic under light/dark system styles, named dark themes (Monokai, Dracula, GitHub Dark, IDLE Dark, Solarized Dark, Gruvbox Dark, One Dark), named light themes (GitHub Light, IDLE New, Solarized Light, Gruvbox Light, One Light), full page/background coverage, math/Mermaid backgrounds, high contrast, persistence across restart, and unchanged note bytes. Environment limitation: no `/dev/dri` or interactive visual/screenshot automation was available, so startup was smoke-tested with `GSK_RENDERER=cairo` and isolated `XDG_CONFIG_HOME`/`XDG_STATE_HOME` (ran without startup errors until timeout); visual inspection remains pending on an interactive desktop.

## 6. Refactoring

- [x] 6.1 Refactor the changed theme, preferences, and GTK adapter code to remove leftover appearance/reading-theme duplication and simplify theme-to-palette-to-surface plumbing without altering specified behavior; verify all strict checks from task 5.1 still exit 0.
