---
title: Managing Pages
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - documentation
  - user-guide
---

# Managing Pages

- Create a page with **New Page** (`Ctrl+N`), either from the header bar or from the empty-notebook placeholder. It immediately creates and opens the next `Unnamed Page N` in Edit view in the notebook root or inside the current page's subpage folder, writes a leading body heading `# Unnamed Page N` while omitting YAML `title`, and focuses the title field. Titled page and journal creation likewise writes `# <visible title>` as the first body line. Type a title to rename the page to a lowercase hyphenated slug; renames update the filename and YAML `title` but do not rewrite the body heading. Use `/` or `\` separators in the title to create nested pages when needed.
- Use the **Page Menu** in the header bar for **Move…**, **Properties**, and **Delete**. Right-click any page row in the sidebar (or press the Menu key / `Shift+F10` on a focused page row) for **New Subpage**, **Rename…**, **Move…**, **Properties**, and **Delete**; edit an open page's title in Edit view or use **Rename…** from the sidebar.
- Moving a page moves its `.md` file and same-named subpage folder together, preserves subpage contents, rejects collisions and moves into itself or its subpages, and updates relative links to the page and all moved descendants.
- Delete snapshots and removes the page content file and its complete subpage folder, and shows a **Page deleted** toast with **Undo** that restores the entire subtree while the toast is active.
- Operations never overwrite another page; validation and collision errors appear inline in the title field or open dialog.

See also: [Notebooks](notebooks.md), [Reading and Editing Pages](reading-and-editing.md), and [Links](links.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
