---
mime: application/x-cartapacio-note
title: Verification
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-18T23:58:00+00:00
tags:
  - documentation
  - development
---

# Verification

Run the full verification suite from the project root before submitting a change:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
openspec validate --all --strict
```

All commands must exit with status code 0.

`cargo test` includes a repository-wide source-size lint (`tests/source_file_length.rs`) that fails if any Rust source file exceeds 1000 lines, ignoring `.git/`, `target/`, and local `tmp/` scratch directories. Split large modules along cohesive responsibilities before reaching the limit.

`cargo test` also runs the documentation notebook validation (`tests/docs_cartapacio.rs`), which scans `docs/` as a Cartapacio notebook, checks page metadata and leading headings, and verifies internal documentation links.

Translation catalogs are checked with `scripts/i18n.sh check`; see [Internationalization](internationalization.md) for extraction, compilation into ignored output, and the source-only rule. `cargo test` also includes integration coverage for catalog extraction, template freshness, header validation, compilation, localized desktop generation (`tests/i18n_tooling.rs`), shipped-locale completeness for `es`, `fr`, `de`, `pt_BR`, and `it`, plural rules and English fallbacks (`tests/i18n_catalog.rs`), and local release installer installation, localization, fallback, update, reinstall, and failure preservation (`tests/release_installer.rs`). Complete the [Locale Verification](locale-verification.md) checklist before releasing a locale.

See also: [API Documentation](api-documentation.md), [Manual UI Verification](manual-ui-verification.md), [Internationalization](internationalization.md), [Locale Verification](locale-verification.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
