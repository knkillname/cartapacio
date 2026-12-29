---
mime: application/x-cartapacio-note
title: Adding a Markdown Capability
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
---

# Adding a Markdown Capability

Capabilities are compile-time, first-party TypeScript declarations bundled with Cartapacio; there is no dynamic loading, external plugin files, network download, or plugin ABI.

1. Add one `CapabilityDescriptor` to `CAPABILITIES` in `src/core/features/registry.ts` with a unique kebab-case `id`, localized label/description keys or strings, `defaultEnabled`, and `availability`. The descriptor validation, generated Notebook Settings capability rows, preference persistence, and `resolveNotebookSettings` feature resolution pick it up automatically. For a complete Markdown syntax profile that should be gated as a notebook-scoped shell plugin rather than a capability, follow the default-enabled `github-markdown` descriptor in `SHELL_PLUGINS` and pass its resolved active state into `MarkdownFeatures`.
2. Keep document parsing and view-model logic UI-independent in `src/core/document/` (for example the Markdown parser/normalizer or a pure preview helper) with unit tests. Optional syntax must leave raw source text intact and produce explicit fallback content when disabled or malformed.
3. Add the Read-view renderer component under `src/renderer/src/components/` (or a pure render helper under `src/renderer/src/read/`) and gate it on the resolved capability state so disabling the capability shows the baseline Markdown/text fallback immediately without modifying note bytes. Keep Edit view source unchanged. Add any capability-specific CSS under `src/renderer/src/styles/` and import it from `src/renderer/src/main.ts`.
4. Use translated messages via the renderer i18n helpers (`t`, `tn`, `tf`, `tnf`) for any new user-facing text, add source files with translatable calls to `po/POTFILES`, and update `po/cartapacio.pot` plus all shipped `.po` catalogs under `po/<locale>/LC_MESSAGES/` so `scripts/i18n/i18n.sh check` stays green.
5. Document the user-facing syntax, fallback behavior, and a live example in this documentation notebook, and run the full [verification suite](verification.md)—including core/component tests, TypeDoc, and catalog checks—before submitting.

See also: [Adding a Shell Plugin](adding-a-shell-plugin.md), [Preferences, Capabilities, and Plugins](../user-guide/preferences-and-plugins.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
