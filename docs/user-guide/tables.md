---
mime: application/x-cartapacio-note
title: Tables
created: 2026-12-19T03:11:00+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Tables

- **Tables** is enabled by default and renders GitHub-style pipe tables in Read view as accessible grid widgets with header emphasis, column alignment (`:---` left, `:---:` center, `---:` right), wrapped cells, and inline emphasis, strong text, code spans, links, and task markers. Disable it for the active notebook in **Notebook Settings** to show table source as ordinary paragraph text.
- Cell text wraps at word boundaries and columns keep natural widths so words are not split mid-word. The Read view page width adapts intelligently to its content and the window: pages without wide content keep the normal comfortable reading measure, pages containing wide tables expand up to the available window width so all columns fit, and if the window is still too narrow the table scrolls horizontally inside the reading area. Tables follow the selected color theme and high-contrast settings without relying on color alone, and keep surrounding paragraphs, links, and headings working normally. Tables are rendered in memory without modifying the note file or creating cache files inside the notebook.
- Edit view always shows the original pipe-table Markdown source unchanged. When **Tables** is disabled, Read view also preserves the pipe syntax as ordinary paragraph text; with optional capabilities disabled, table syntax remains part of the strict Markdown baseline.

## Example

| Feature | Default | Alignment |
| :--- | :---: | ---: |
| **Tables** | Enabled | 1 |
| Nested `code` | Available | 2 |
| [Home](../home.md) link | Preserved | 3 |

See also: [Reading and Editing Pages](reading-and-editing.md) and [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
