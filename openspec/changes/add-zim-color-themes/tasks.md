# Tasks

## 1. Theme model and palettes

- [x] 1.1 Extend `ThemeSpec` with an explicit link anchor and preserve every existing named theme's current link color in `src/theme/palette.rs` and `src/theme/themes.rs`; verify `cargo test theme` passes.
- [x] 1.2 Add `ColorTheme::ZimLight` and `ColorTheme::ZimDark` with stable ids, labels, light/dark polarity, Tango-derived anchors, `COLOR_THEMES` registration, and `named_spec` entries; verify theme unit tests cover ids, labels, polarity, and anchors.

## 2. Tests and localization

- [x] 2.1 Update theme tests for the 15-theme registry, polarity counts, Zim anchors, distinct heading/link colors, contrast targets, high-contrast flattening, preferences round-trip, and alphabetical localized selector ordering; verify `cargo test theme`, `cargo test storage`, and Preferences dialog tests pass.
- [x] 2.2 Refresh `po/cartapacio.pot`, add complete Spanish translations for `Zim Light` and `Zim Dark`, and verify `scripts/i18n.sh check` and `cargo test --test i18n_catalog` pass without generated `.mo` files in the repository.

## 3. Specification

- [x] 3.1 Add the `reading-themes` delta spec for the expanded selector and polarity lists with existing scenarios preserved, and verify `openspec validate --all --strict` passes.

## 4. Documentation

- [x] 4.1 Update `docs/user-guide/preferences-and-plugins.md`, `docs/user-guide/reading-and-editing.md`, `docs/development/manual-ui-verification.md`, and `CHANGELOG.md` to document the Zim Light and Zim Dark themes, their Tango/Zim inspiration, and verification coverage; refresh affected `updated` timestamps and keep relative links valid.

## 5. Refactoring and strict verification

- [x] 5.1 Review and simplify the changed theme specification, palette derivation, and tests without altering behavior, then verify `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`, and `scripts/i18n.sh check` all exit 0.
