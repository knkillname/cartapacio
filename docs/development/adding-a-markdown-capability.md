---
mime: application/x-cartapacio-note
title: Adding a Markdown Capability
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T12:00:00+00:00
tags:
  - documentation
  - development
---

# Adding a Markdown Capability

Capabilities and shell plugins are compile-time, in-repository modules; there is no dynamic loading, external plugin files, or plugin ABI.

1. Create a UI-independent directory under `src/capabilities/<capability>/` with a documented `mod.rs` implementing the `Capability` trait from `src/capabilities/mod.rs`. Keep renderer adapters, helpers, and `tests.rs` in that directory, and keep core capability modules independent from GTK widgets and app code.
2. Return a `CapabilityDescriptor` with a stable kebab-case identifier, label, description, default state, and availability. Override only the contribution hooks the capability needs: parser options, declarative preview elements with fallback content, structured side-panel content rendered beside the Read view, or structured page-detail sections rendered generically in the Properties dialog.
3. Declare `pub mod <capability>;` in `src/capabilities/mod.rs` and register exactly one entry in the static `CAPABILITIES` list. The generated Notebook Settings capability rows, preference persistence, feature resolution, and validation tests pick it up automatically.
4. Keep capability behavior declarative and UI-independent, add unit tests for its descriptors and contributions (including disabled behavior), and document user-facing syntax and fallback behavior in this documentation notebook. Run the full [verification suite](verification.md) before submitting.

See also: [Adding a Shell Plugin](adding-a-shell-plugin.md), [Preferences, Capabilities, and Plugins](../user-guide/preferences-and-plugins.md), and [OpenSpec Workflow](openspec-workflow.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
