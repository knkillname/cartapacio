---
title: Development
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - documentation
  - development
---

# Development

The repository includes an Ubuntu 26.04 dev container with Rust, the GTK4/libadwaita dependencies, OpenCode, OpenSpec, and access to the host desktop session. Open it with VS Code Dev Containers or the `@devcontainers/cli` CLI.

UI-independent logic lives in `src/lib.rs` modules with unit tests; GTK UI code lives in `src/app.rs` and `src/app/`. Code style is enforced by `rustfmt.toml` and strict Clippy lints in `Cargo.toml`. All repository content—code, docs, configs, and OpenSpec artifacts—is written in English.

## Contributor guides

- [Verification](development/verification.md) — the full strict verification suite and source-size lint.
- [API Documentation](development/api-documentation.md) — rustdoc comments, doctests, and warning-free documentation builds.
- [Manual UI Verification](development/manual-ui-verification.md) — host desktop checks for Preferences, Properties, and the Table of Contents side panel.
- [Adding a Markdown Capability](development/adding-a-markdown-capability.md) — extending the compile-time capability registry.
- [Adding a Shell Plugin](development/adding-a-shell-plugin.md) — extending the compile-time shell plugin registry.
- [OpenSpec Workflow](development/openspec-workflow.md) — proposals, specs, tasks, validation, and the documentation update rule.

See [Note Format](note-format.md) for the file format, [Installation](installation.md) for local build prerequisites, and [Collaborating](collaborating.md) for contribution expectations.

Back to the [Cartapacio Documentation](home.md).
