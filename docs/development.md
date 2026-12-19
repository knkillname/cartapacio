---
mime: application/x-cartapacio-note
title: Development
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-18T23:50:00+00:00
tags:
  - documentation
  - development
---

# Development

The repository includes an Ubuntu 26.04 dev container with Rust, the GTK4/libadwaita dependencies, OpenCode, OpenSpec, and access to the host desktop session. Open it with VS Code Dev Containers or the `@devcontainers/cli` CLI.

UI-independent logic lives in `src/lib.rs` modules with unit tests; GTK UI code lives in `src/app/mod.rs` and `src/app/`. Modules with child files use a directory with `mod.rs`; document parsing, note codec, preview rendering, and SVG rasterization live under `src/document/`; notebook scanning, page management, `cartapacio.toml` configuration, effective settings, initial-page resolution, journal workflows, links, page resources, and tasks live under `src/notebook/` (`config/`, `settings/`, `resources/`, `initial_page.rs`, `journal.rs`, `links/`, and `tasks.rs`); app-wide preferences and persisted state live under `src/storage/`; shared Read-view theme tokens live in `src/theme/` with the GTK adapter in `src/app/style.rs`; modal dialogs live under `src/app/dialogs/` (`notebook_settings/`, `preferences.rs`, and `properties/`), and the Resource Explorer lives under `src/app/resources/`; and each Markdown capability or shell plugin has its own directory under `src/capabilities/` or `src/plugins/`. Code style is enforced by `rustfmt.toml` and strict Clippy lints in `Cargo.toml`. All repository content—code, docs, configs, and OpenSpec artifacts—is written in English.

## Contributor guides

- [Verification](development/verification.md) — the full strict verification suite and source-size lint.
- [API Documentation](development/api-documentation.md) — rustdoc comments, doctests, and warning-free documentation builds.
- [Manual UI Verification](development/manual-ui-verification.md) — host desktop checks for Preferences, Notebook Settings, Properties, and the Table of Contents side panel.
- [Internationalization](development/internationalization.md) — gettext catalogs, supported languages, source-only translation rules, string freeze, and locale workflow.
- [Translation Glossary](development/translation-glossary.md) — canonical product terms and multilingual renderings for translators.
- [Locale Verification](development/locale-verification.md) — automated checks and the manual per-locale release checklist.
- [Adding a Markdown Capability](development/adding-a-markdown-capability.md) — extending the compile-time capability registry.
- [Adding a Shell Plugin](development/adding-a-shell-plugin.md) — extending the compile-time shell plugin registry.
- [OpenSpec Workflow](development/openspec-workflow.md) — proposals, specs, tasks, validation, and the documentation update rule.

See [Note Format](note-format.md) for the file format, [Installation](installation.md) for local build prerequisites, and [Collaborating](collaborating.md) for contribution expectations.

Back to the [Cartapacio Documentation](home.md).
