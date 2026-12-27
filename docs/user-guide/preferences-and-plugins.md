---
mime: application/x-cartapacio-note
title: Preferences, Capabilities, and Plugins
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-19T03:11:00+00:00
tags:
  - documentation
  - user-guide
---

# Preferences, Capabilities, and Plugins

- Open **Preferences** from the main menu or press `Ctrl+,` to choose the app-wide Color Theme and configure global shell plugins. Optional Read-view Markdown capabilities and notebook-scoped shell plugins live only in **Notebook Settings** so feature controls are not duplicated.
- **Color Theme** offers **Automatic** (default), **Dracula**, **GitHub Dark**, **GitHub Light**, **Gruvbox Dark**, **Gruvbox Light**, **IDLE Dark**, **IDLE New**, **Monokai**, **One Dark**, **One Light**, **Solarized Dark**, **Solarized Light**, **Zim Dark**, and **Zim Light**. **Automatic** follows the system light or dark style and uses runtime Adwaita colors with the colorblind-safe Read-view palette. Named themes declare a light or dark polarity that switches the whole application through libadwaita, so the window, sidebar, header bar, dialogs, and Edit view keep native Adwaita styling for that polarity while the Read view gets the theme's complete page background, body ink, links, rules, inline-code and code-block surfaces, headings, task markers, and syntax colors. **GitHub Light**, **IDLE New**, **Solarized Light**, **Gruvbox Light**, **One Light**, and **Zim Light** are light themes; **Monokai**, **Dracula**, **GitHub Dark**, **IDLE Dark**, **Solarized Dark**, **Gruvbox Dark**, **One Dark**, and **Zim Dark** are dark themes. **IDLE New** and **IDLE Dark** follow Python IDLE's respective light and dark editor palettes, Solarized, Gruvbox, and One follow their classic light and dark schemes, and **Zim Light** and **Zim Dark** draw on Zim Desktop Wiki's Tango-based palette with green headings, blue links, and warm code and accent colors. The dropdown lists themes alphabetically by their displayed localized name. Every theme keeps contrast-checked colors against the active page or code surface, preserves non-color cues, and high contrast ignores named decorative colors and page backgrounds to flatten to the active system foreground and background.
- The **Color Theme** dropdown exposes its unique access key within the Preferences dialog, and its accessible name omits mnemonic markers.
- Preferences also shows a **Plugins** group with one accessible switch row for each registered global shell plugin—currently **Breadcrumbs**—showing its label, description, effective state, and availability reason when unavailable. Global shell plugins apply to every notebook or none: toggling writes the app-wide preference immediately, updates the running shell without restarting, and keeps notebook files unchanged. Unavailable global plugins stay insensitive while retaining their stored preference, and notebook-scoped plugins or Markdown capabilities are never duplicated in Preferences.
- Open **Notebook Settings** from the main menu to override capabilities and plugins for one notebook through the root `cartapacio.toml` file. Its generated **Capabilities** group and **Plugins** group present an accessible switch row with the feature label, description, effective state, and availability reason for every registered capability and notebook-scoped shell plugin; global shell plugins such as **Breadcrumbs** are configured only in Preferences. Notebook overrides win in that notebook for capabilities and notebook-scoped plugins while unspecified settings inherit the global defaults; **Use Global Default** removes an override and returns that row to the inherited state. Toggling a capability while a page is open in Read view refreshes it immediately, and disabling a notebook-scoped shell plugin applies its entry points immediately without restarting; Edit view always shows raw Markdown source. Notebook Settings never writes app-wide preferences outside the notebook.
- Labelled controls across Preferences and Notebook Settings follow GNOME HIG writing conventions: header capitalization for headings and controls, sentence capitalization for explanatory text, typographic apostrophes (`’`), ellipses only on actions requiring further input such as `Choose…` and `Add…`, and no trailing periods on headings, descriptions, or single-sentence messages.
- Preference state is app-wide and persists atomically under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`. The current format is version 2 and stores a `color-theme` key alongside global shell plugin switches such as `breadcrumbs`; existing capability and notebook-scoped plugin defaults in that file remain readable for backward compatibility, without exposing those controls in Preferences. The app preferences file is never stored inside notebook folders, and changing color theme, global shell plugins, or notebook overrides never modifies page files. The Contents panel visibility is window state stored separately as `toc_open` in `state.conf` rather than as a capability preference.
- All existing optional Markdown capabilities—including **Tables**—and the notebook-scoped **Tasks Explorer** and **Journal** shell plugins are enabled by default. The global **Breadcrumbs** shell plugin is disabled by default, so no breadcrumb bar appears until you enable it in Preferences for all notebooks. Disabling every feature restores strict CommonMark plus task-list checkboxes.
- Explicitly saved color themes are preserved across restarts. Legacy version-1 preference files migrate automatically: a named `reading-theme` wins over the old legacy appearance value, `colorblind-safe` or a missing reading theme migrates to **Automatic** while ignoring the legacy appearance, and the legacy `idle-classic` identifier migrates to **IDLE New**. Unexpected or malformed preferences files fall back to defaults, unknown capability or plugin identifiers are ignored, and unavailable features keep their stored state so they apply again once available.

## Included capabilities and plugins

- [Table of Contents](table-of-contents.md) — right-hand Contents side panel in Read view.
- [Tables](tables.md) — GitHub-style pipe tables rendered as accessible grids in Read view.
- [LaTeX Math](latex-math.md) — inline and display formula rendering.
- [Mermaid Diagrams](mermaid-diagrams.md) — fenced Mermaid diagram rendering.
- [Page Information](page-information.md) — backlinks, related pages, and page facts in the Properties dialog.
- [Journal](journal.md) — the **Journal** shell plugin for daily entries and the sidebar calendar view.
- [Tasks](tasks.md) — the **Tasks Explorer** shell plugin.
- [Breadcrumbs](reading-and-editing.md) — the default-disabled global **Breadcrumbs** shell plugin, configured in Preferences, for clickable page hierarchy navigation in a dedicated bar beneath the content header.

Each feature page includes an example in this documentation notebook, so you can browse these pages in Cartapacio to see the enabled capabilities and plugins in action before changing notebook overrides.

See [Notebooks](notebooks.md) for per-notebook overrides and the format-preserving `cartapacio.toml` settings dialog. Contributors can extend these registries as described in [Adding a Markdown Capability](../development/adding-a-markdown-capability.md) and [Adding a Shell Plugin](../development/adding-a-shell-plugin.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
