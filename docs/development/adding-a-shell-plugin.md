---
mime: application/x-cartapacio-note
title: Adding a Shell Plugin
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-19T02:46:00+00:00
tags:
  - documentation
  - development
---

# Adding a Shell Plugin

1. Create a UI-independent directory under `src/plugins/<plugin>/` with a documented `mod.rs` implementing the `ShellPlugin` trait and returning a `ShellPluginDescriptor` with a stable kebab-case identifier, label, description, default enabled state, configuration scope, and availability. Use the default notebook scope when the plugin can be overridden per notebook, or `.global()` for an app-wide shell plugin that applies to every notebook or none. Core plugin modules must not depend on GTK.
2. Declare and re-export the plugin in `src/plugins/mod.rs`, and register exactly one entry in the static `SHELL_PLUGINS` list. Built-in examples include the notebook-scoped `tasks-explorer` and `journal` plugins and the default-disabled global `breadcrumbs` plugin. Notebook-scoped plugins appear in the generated **Plugins** group in Notebook Settings and accept notebook overrides, while global plugins appear as app-wide switches in Preferences and ignore notebook overrides; preference persistence, validation tests, and `ShellPluginSet` activation queries pick both up automatically.
3. Keep the plugin's shell integration under `src/app/plugins/<plugin>/` gated by the resolved `ShellPluginSet` so disabling it hides entry points and leaves any active view cleanly without modifying notes.
4. Add unit tests for the descriptor, validation, and activation state, then run the full [verification suite](verification.md) before submitting.

See also: [Adding a Markdown Capability](adding-a-markdown-capability.md), [Preferences, Capabilities, and Plugins](../user-guide/preferences-and-plugins.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
