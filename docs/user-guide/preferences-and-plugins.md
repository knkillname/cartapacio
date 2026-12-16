---
title: Preferences, Capabilities, and Plugins
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T20:15:47+00:00
tags:
  - documentation
  - user-guide
---

# Preferences, Capabilities, and Plugins

- Open **Preferences** from the main menu or press `Ctrl+,` to choose the app appearance, the Markdown reading theme, and optional Read-view Markdown capabilities and shell plugins.
- **Appearance** offers **Follow System** (default), **Light**, and **Dark**. The choice applies to the whole application through libadwaita and is persisted globally, so it applies to every notebook.
- **Reading → Color Theme** selects colors used only by rendered Markdown content: **Colorblind-safe** (default), **Monokai**, **Dracula**, **GitHub Light**, **GitHub Dark**, and **IDLE Classic**. Named themes recolor Read-view headings, task markers, code-block surfaces, and syntax tokens while sidebar, header bar, dialogs, and Edit view stay standard libadwaita. **IDLE Classic** follows Python IDLE's light editor palette with orange keywords, purple built-ins and types, blue definitions, green strings, and red comments; every theme keeps contrast against the active page or code surface, preserves non-color cues, and flattens to the system foreground/background in high-contrast mode.
- The **Markdown** and **Plugins** groups toggle optional Read-view Markdown capabilities and shell plugins. They are generated from the built-in capability and shell plugin registries, with an accessible switch row per feature; unavailable entries appear insensitive with a short reason.
- Preference state is app-wide and persists atomically under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`. It is never stored inside notebook folders, and changing appearance, reading theme, capability, or plugin preferences never modifies page files.
- All existing optional Markdown capabilities and the **Tasks Explorer** and **Journal** shell plugins are enabled by default. Toggling a capability while a page is open in Read view refreshes it immediately, and toggling a shell plugin applies its entry points immediately without restarting; Edit view always shows raw Markdown source. Disabling every feature restores strict CommonMark plus task-list checkboxes.
- Open **Notebook Settings…** from the main menu to override capabilities and plugins for one notebook through the root `cartapacio.toml` file. Notebook overrides win in that notebook while unspecified settings keep inheriting these app-wide Preferences; when a notebook overrides a feature, changing its app-wide preference affects only inherited notebooks. **Use Global Preference** in Notebook Settings removes an override and returns that row to the app-wide state. App-wide Preferences itself never writes inside notebooks.
- Explicitly saved `false` preferences, the selected appearance, and the selected reading theme are preserved across restarts. Legacy preference files without appearance or theme keys load with `Follow System` and `Colorblind-safe` defaults. Unexpected or malformed preferences files fall back to defaults, unknown capability or plugin identifiers are ignored, and unavailable features keep their requested preference so it applies again once available.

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
