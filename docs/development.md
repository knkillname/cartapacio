---
mime: application/x-cartapacio-note
title: Development
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-26T19:05:00+00:00
tags:
  - documentation
  - development
---

# Development

Cartapacio is implemented as one TypeScript codebase with an isomorphic core under `src/core/`, an Electron host under `src/electron/`, and a Vue 3 renderer under `src/renderer/`. UI-independent document, notebook, link, task, search, config, theme, i18n, and feature-registry logic lives in the core; the Electron host owns filesystem, watcher, IPC, security, and platform adapters; Vue owns the GNOME HIG / Adwaita-inspired interface.

Linux on Ubuntu 26.04 is the primary release target. macOS runs the same Electron codebase for development, while browser and Android ports are future degraded-capability adapters behind the same core ports. There is no Rust backend, no third-party plugin runtime, no local HTTP loopback server, and no network fetching for content or assets.

## Contributor guides

- [Release Checklist](development/release-checklist.md) — ordered human and automated checks before tagging a release.
- [Verification](development/verification.md) — strict formatting, lint, typecheck, tests, build, documentation, OpenSpec, and packaging checks.
- [API Documentation](development/api-documentation.md) — TSDoc comments, TypeDoc checks, and examples.
- [Manual UI Verification](development/manual-ui-verification.md) — host desktop checks.
- [Internationalization](development/internationalization.md) — gettext catalogs, supported languages, and source-only rules.
- [Translation Glossary](development/translation-glossary.md) — canonical product terms and translations.
- [Locale Verification](development/locale-verification.md) — per-locale release checks.
- [Adding a Markdown Capability](development/adding-a-markdown-capability.md) — extending the internal capability registry.
- [Adding a Shell Plugin](development/adding-a-shell-plugin.md) — extending the internal feature registry.
- [Platform Spikes and ADRs](development/platform-spikes.md) — architecture decisions for adapters, security, concurrency, indexing, and portability.
- [OpenSpec Workflow](development/openspec-workflow.md) — proposals, specs, tasks, and validation.

See [Note Format](note-format.md) for the file format, [Installation](installation.md) for prerequisites, and [Collaborating](collaborating.md) for contribution expectations.

Back to the [Cartapacio Documentation](home.md).
