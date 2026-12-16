---
title: Reading and Editing Pages
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T18:11:54+00:00
tags:
  - documentation
  - user-guide
---

# Reading and Editing Pages

- Existing pages open in the rendered Read view using strict CommonMark; the content area shows only the rendered Markdown body with no separate static title heading, and any visible page title in Read comes from the Markdown content itself (newly created pages include a leading body H1). Use the header bar **Edit** button or `Ctrl+E` to enter Edit view; the button becomes **Done**, and **Done** or `Ctrl+E` flushes pending changes before returning to Read. If flushing fails, Edit stays open with the page banner and **Retry** action.
- Read view uses a centered column with a comfortable line length, relaxed body leading, and a restrained heading hierarchy built on the system sans-serif font, while code uses the system monospace font. H1–H3 scale in distinct steps, H4–H6 stay at body scale and remain distinct by weight and ink, and emphasis uses a true italic face when available or a controlled weight and secondary ink instead of a synthesized oblique. The column scales with system large-text settings, while Edit view keeps a wider source-editing width.
- Read view derives its ink, secondary text, link accent, code surfaces, and rules from the active theme, so light and dark styles update together. Links stay underlined, code spans use a subtle inline surface, code blocks use a full rectangular surface around the whole block, quotes use an inset vertical rule, list markers use secondary ink with hanging indentation, and thematic breaks render as horizontal rules. In high-contrast mode decorative tints flatten to the system foreground and background while weight, underlines, borders, monospace, and structural rules keep content distinguishable without relying on color alone. Inline and display LaTeX math and Mermaid diagrams share the Read-view palette, typography scale, and system UI font, and inline formulas align to the surrounding text baseline.
- In Edit view the page title is an inline text field; Read view never shows an editable title field or a separate static title heading. Commit a new title with Return or by moving focus away to rename the page's `.md` file and same-named folder, update YAML `title`, and rewrite links; press `Esc` to restore the previous title. Renaming does not rewrite an existing body heading. Collisions show an inline error and keep the old filename.
- Untitled pages display placeholders `Unnamed Page 1`, `Unnamed Page 2`, and so on with slug bases such as `unnamed-page-1`; clearing and committing a title renames the page to the next available placeholder. Untitled front matter omits `title`.
- Body edits autosave after a short pause and flush before leaving Edit, switching pages or notebooks, navigating history, or closing the window. `Ctrl+S` flushes immediately; there is no Save button or unsaved-changes dialog. A failed save keeps edits in memory and shows a persistent page banner with **Retry**.
- Opening an implicit page shows an empty editable draft in Edit view titled with the directory name without creating a file until its body or title is edited. New pages and newly created journal entries also open in Edit view with a leading body H1 matching their visible title; existing journal entries open in Read view.
- Saving is atomic, refreshes the `updated` timestamp, and preserves unknown YAML metadata. Existing notes and implicit-draft first saves keep only the user's body content and are not retrofitted with a title heading.
- Choose **Properties** from the Page Menu or any sidebar page-row context menu to edit string `tags` tokens, inspect read-only `Created` and `Updated` timestamps, and, when the **Page Information** capability is enabled, browse its collapsible sections (`What Links Here`, `See Also`, `Related Pages`, and `Page Facts`) computed from the current notebook snapshot. Disabling the capability leaves only the base tags and timestamp properties. Context-menu properties target the clicked page without changing the open editor, page selection, or navigation history; unexpected `tags` shapes stay read-only and unchanged, and tag edits refresh the capability sections in the open dialog without losing tag focus.
- Malformed front matter opens an error placeholder without modifying the file.

See also: [Note Format](../note-format.md), [Table of Contents](table-of-contents.md), and [Page Information](page-information.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
