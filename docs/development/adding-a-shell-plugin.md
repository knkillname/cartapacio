---
mime: application/x-cartapacio-note
title: Adding a Shell Plugin
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T11:05:00+00:00
tags:
  - documentation
  - development
---

# Adding a Shell Plugin

1. Add one `ShellPluginDescriptor` to `SHELL_PLUGINS` in `src/core/features/registry.ts` with a unique kebab-case `id`, label, description, `defaultEnabled`, `scope` (`'notebook'` for per-notebook overrides or `'global'` for an app-wide switch), and `availability`. Validation tests enforce unique ids and non-empty metadata/reasons.
2. Resolve plugin state through `src/core/features/preferences.ts` and `src/core/features/settings.ts`: notebook-scoped plugins inherit app defaults and accept `[plugins] <id>` overrides in `cartapacio.toml`, while global plugins are stored in app preferences and ignore notebook overrides. The generated **Notebook Settings** and **Preferences** switch rows pick descriptors up automatically with scope filtering.
3. Keep shell integration in the Vue renderer (`src/renderer/src/App.vue`, stores under `src/renderer/src/stores/`, and components under `src/renderer/src/components/`) gated by the resolved feature state so disabling the plugin immediately hides its entry points, shortcuts, and active view without changing note files. Built-in examples are the notebook-scoped `journal` and default-enabled `productivity` plugins, the default-enabled notebook-scoped `trash` plugin (which also gates deletion persistence and optional retention), the default-disabled notebook-scoped `tasks-explorer` plugin, and the default-disabled global `breadcrumbs` plugin. The `productivity` plugin is the larger first-party example: its pure domain lives under `src/core/productivity/`, host orchestration and IPC validation under `src/electron/main/productivity/`, and its localized renderer surfaces under `src/renderer/src/components/productivity/` and `src/renderer/src/stores/productivity.ts`.
4. Add translated UI text through the renderer i18n helpers, list new source files in `po/POTFILES`, update all shipped catalogs, and add unit/component tests for the descriptor, validation, preference inheritance/overrides, live enable/disable behavior, and keyboard/accessible states. The gettext extractor also reads `label` and `description` fields from `src/core/features/registry.ts`, so plugin display metadata and its shipped translations are covered by catalog checks.
5. When a plugin suggests localized default note or folder names, keep labels and suggestion tables in the shipped locale set, persist accepted paths explicitly in notebook configuration, and treat interface-language changes as label/format changes only; never rename or move notes automatically.
6. Update this documentation notebook when the plugin has user-facing behavior and run the full [verification suite](verification.md) before submitting.

See also: [Adding a Markdown Capability](adding-a-markdown-capability.md), [Preferences, Capabilities, and Plugins](../user-guide/preferences-and-plugins.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
