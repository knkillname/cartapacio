---
title: Managing Pages
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T05:44:03+00:00
tags:
  - documentation
  - user-guide
---

# Managing Pages

- Create a page with **New Page** (`Ctrl+N`), either from the header bar or from the empty-notebook placeholder. The header bar shows **New Page** only while a notebook is open, keeps no duplicate **Open Notebook** button, and separates its navigation, creation, page, view, and mode control groups with spacers that hide with empty groups. New Page immediately creates and opens the next `Unnamed Page N` in Edit view in the notebook root or inside the current page's subpage folder, writes a leading body heading `# Unnamed Page N` while omitting YAML `title`, and focuses the title field. Titled page and journal creation likewise writes `# <visible title>` as the first body line. Type a title to rename the page to a lowercase hyphenated slug; renames update the filename and YAML `title` but do not rewrite the body heading. Use `/` or `\` separators in the title to create nested pages when needed.
- Use the **Page Menu** in the header bar for **Move…**, **Properties**, and **Delete**, or press `Alt+Return` while a page is open in Read or Edit view to open **Properties** for that page; `Alt+Return` has no effect in the Tasks view or without an open page. Right-click any page row in the sidebar (or press the Menu key / `Shift+F10` on a focused page row) for **New Subpage**, **Rename…**, **Move…**, **Properties**, and **Delete**; edit an open page's title in Edit view or use **Rename…** from the sidebar. Menu items expose unique access keys per menu, and labelled dialog controls use access keys with accessible names free of mnemonic markers.
- Moving a page moves its `.md` file and same-named subpage folder together, preserves subpage contents, rejects collisions and moves into itself or its subpages, and updates relative links to the page and all moved descendants.
- Delete snapshots and removes the page content file and its complete subpage folder, and shows a **Page deleted** toast with **Undo** that restores the entire subtree while the toast is active.
- Operations never overwrite another page; validation and collision errors appear inline in the title field or open dialog.
- A notebook can configure a page template in `[page] template` or **Notebook Settings**. New Page, New Subpage, automatic initial-page creation, and journal creation keep their automatic level-one title heading and append the template page's Markdown body after a blank line, without copying the template's front matter. If the configured template is missing, unreadable, or ignored, the page is still created with only its heading and a toast explains the fallback. Dialog labels follow HIG writing conventions: `Rename…`, `Move…`, `Choose…`, and `Add…` keep their ellipses because they need further input, while `Notebook Settings` and `Properties` omit them, apostrophes are typographic, and single-sentence messages omit trailing periods.
- Pages inside configured ignored folders are hidden from the sidebar, destination pickers, task aggregation, searches, and links without deleting their files; manage the list from **Notebook Settings** or `ignored_folders` in `cartapacio.toml`.

See also: [Notebooks](notebooks.md), [Reading and Editing Pages](reading-and-editing.md), and [Links](links.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
