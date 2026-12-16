---
title: Preferences, Capabilities, and Plugins
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T19:05:00+00:00
tags:
  - documentation
  - user-guide
---

# Preferences, Capabilities, and Plugins

- Open **Preferences** from the main menu or press `Ctrl+,` to toggle optional Read-view Markdown capabilities and shell plugins. The dialog is generated from the built-in capability and shell plugin registries, with an accessible switch row per feature in the **Markdown** and **Plugins** groups; unavailable entries appear insensitive with a short reason.
- Preference state is app-wide and persists atomically under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`. It is never stored inside notebook folders, and toggling a capability or plugin never modifies page files.
- All existing optional Markdown capabilities and the **Tasks Explorer** and **Journal** shell plugins are enabled by default. Toggling a capability while a page is open in Read view refreshes it immediately, and toggling a shell plugin applies its entry points immediately without restarting; Edit view always shows raw Markdown source. Disabling every feature restores strict CommonMark plus task-list checkboxes.
- Open **Notebook Settings…** from the main menu to override capabilities and plugins for one notebook through the root `cartapacio.toml` file. Notebook overrides win in that notebook while unspecified settings keep inheriting these app-wide Preferences; when a notebook overrides a feature, changing its app-wide preference affects only inherited notebooks. **Use Global Preference** in Notebook Settings removes an override and returns that row to the app-wide state. App-wide Preferences itself never writes inside notebooks.
- Explicitly saved `false` preferences are preserved across restarts. Unexpected or malformed preferences files fall back to descriptor defaults, unknown capability or plugin identifiers are ignored, and unavailable features keep their requested preference so it applies again once available.

## Included capabilities and plugins

- [Table of Contents](table-of-contents.md) — right-hand Contents side panel in Read view.
- [LaTeX Math](latex-math.md) — inline and display formula rendering.
- [Mermaid Diagrams](mermaid-diagrams.md) — fenced Mermaid diagram rendering.
- [Page Information](page-information.md) — backlinks, related pages, and page facts in the Properties dialog.
- [Journal](journal.md) — the **Journal** shell plugin for daily entries and the sidebar calendar view.
- [Tasks](tasks.md) — the **Tasks Explorer** shell plugin.

Each feature page includes an example in this documentation notebook, so you can browse these pages in Cartapacio to see the enabled capabilities and plugins in action before changing your preferences.

See [Notebooks](notebooks.md) for per-notebook overrides and the format-preserving `cartapacio.toml` settings dialog. Contributors can extend these registries as described in [Adding a Markdown Capability](../development/adding-a-markdown-capability.md) and [Adding a Shell Plugin](../development/adding-a-shell-plugin.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
