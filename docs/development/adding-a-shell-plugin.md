---
title: Adding a Shell Plugin
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - documentation
  - development
---

# Adding a Shell Plugin

1. Create a UI-independent module (or descriptor implementation) under `src/plugins.rs` implementing the `ShellPlugin` trait and returning a `ShellPluginDescriptor` with a stable kebab-case identifier, label, description, default enabled state, and availability. Core plugin modules must not depend on GTK.
2. Register exactly one entry in the static `SHELL_PLUGINS` list. The generated **Plugins** preferences group, preference persistence, validation tests, and `ShellPluginSet` activation queries pick it up automatically.
3. Keep the plugin's shell integration in `src/app/` gated by the resolved `ShellPluginSet` so disabling it hides entry points and leaves any active view cleanly without modifying notes.
4. Add unit tests for the descriptor, validation, and activation state, then run the full [verification suite](verification.md) before submitting.

See also: [Adding a Markdown Capability](adding-a-markdown-capability.md), [Preferences, Capabilities, and Plugins](../user-guide/preferences-and-plugins.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
