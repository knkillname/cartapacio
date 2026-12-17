---
title: Preferences, Capabilities, and Plugins
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T05:44:03+00:00
tags:
  - documentation
  - user-guide
---

# Preferences, Capabilities, and Plugins

- Open **Preferences** from the main menu or press `Ctrl+,` to choose the app-wide Color Theme and optional Read-view Markdown capabilities and shell plugins.
- **Color Theme** offers **Automatic** (default), **Monokai**, **Dracula**, **GitHub Light**, **GitHub Dark**, **IDLE New**, **IDLE Dark**, **Solarized Light**, **Solarized Dark**, **Gruvbox Light**, **Gruvbox Dark**, **One Light**, and **One Dark**. **Automatic** follows the system light or dark style and uses runtime Adwaita colors with the colorblind-safe Read-view palette. Named themes declare a light or dark polarity that switches the whole application through libadwaita, so the window, sidebar, header bar, dialogs, and Edit view keep native Adwaita styling for that polarity while the Read view gets the theme's complete page background, body ink, links, rules, inline-code and code-block surfaces, headings, task markers, and syntax colors. **GitHub Light**, **IDLE New**, **Solarized Light**, **Gruvbox Light**, and **One Light** are light themes; **Monokai**, **Dracula**, **GitHub Dark**, **IDLE Dark**, **Solarized Dark**, **Gruvbox Dark**, and **One Dark** are dark themes. **IDLE New** and **IDLE Dark** follow Python IDLE's respective light and dark editor palettes, while Solarized, Gruvbox, and One follow their classic light and dark schemes. Every theme keeps contrast-checked colors against the active page or code surface, preserves non-color cues, and high contrast ignores named decorative colors and page backgrounds to flatten to the active system foreground and background.
- The **Markdown** and **Plugins** groups toggle optional Read-view Markdown capabilities and shell plugins. They are generated from the built-in capability and shell plugin registries, with an accessible switch row per feature; unavailable entries appear insensitive with a short reason. The **Color Theme** dropdown and feature switches expose unique access keys within the Preferences dialog, and accessible names omit mnemonic markers.
- Preference state is app-wide and persists atomically under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`. The current format is version 2 and stores a `color-theme` key. It is never stored inside notebook folders, and changing color theme, capability, or plugin preferences never modifies page files. The Contents panel visibility is window state stored separately as `toc_open` in `state.conf` rather than as a capability preference.
- All existing optional Markdown capabilities and the **Tasks Explorer** and **Journal** shell plugins are enabled by default. Toggling a capability while a page is open in Read view refreshes it immediately, and toggling a shell plugin applies its entry points immediately without restarting; Edit view always shows raw Markdown source. Disabling every feature restores strict CommonMark plus task-list checkboxes.
- Open **Notebook Settings** from the main menu to override capabilities and plugins for one notebook through the root `cartapacio.toml` file. Notebook overrides win in that notebook while unspecified settings keep inheriting these app-wide Preferences; when a notebook overrides a feature, changing its app-wide preference affects only inherited notebooks. **Use Global Preference** in Notebook Settings removes an override and returns that row to the app-wide state. App-wide Preferences itself never writes inside notebooks. Labelled controls across Preferences and Notebook Settings follow GNOME HIG writing conventions: header capitalization for headings and controls, sentence capitalization for explanatory text, typographic apostrophes (`’`), ellipses only on actions requiring further input such as `Choose…` and `Add…`, and no trailing periods on headings, descriptions, or single-sentence messages.
- Explicitly saved `false` preferences and the selected color theme are preserved across restarts. Legacy version-1 preference files migrate automatically: a named `reading-theme` wins over the old legacy appearance value, `colorblind-safe` or a missing reading theme migrates to **Automatic** while ignoring the legacy appearance, and the legacy `idle-classic` identifier migrates to **IDLE New**. Unexpected or malformed preferences files fall back to defaults, unknown capability or plugin identifiers are ignored, and unavailable features keep their requested preference so it applies again once available.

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
