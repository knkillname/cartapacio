---
mime: application/x-cartapacio-note
title: Page Information
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Page Information

- **Page Information** is enabled by default and adds collapsible Page Information sections to the **Properties** dialog; disable it for the active notebook in **Notebook Settings** to leave only the base Tags, Created, and Updated properties. Read view never renders a Page Information panel, toggle, or page-extra box before or after the Markdown body, and Edit view never shows it either.
- When enabled, Properties shows a collapsible `Page Information` group with `What Links Here`, `See Also`, `Related Pages`, and `Page Facts` in that order, plus concise accessible empty-state messages when a link or related-page section has no entries.
- `What Links Here` lists distinct other pages with valid internal links resolving to the targeted page, sorted by display title; self-links, duplicate links, external links, broken links, escaping links, asset links, and non-note Markdown links are ignored. `See Also` lists distinct outgoing internal targets in first-appearance order using the same link classifier, ignoring external, broken, escaping, asset, code-block, inline-code, and image destinations. Pending pages are matched through their logical sibling `.md` path and count as backlinks.
- `Related Pages` lists distinct other pages sharing at least one string tag, ordered by shared-tag count then display title; pages with unexpected tag shapes are skipped. `Page Facts` shows the display title, notebook-relative path, tags (or a clear missing/unsupported indication), managed created and updated timestamps when present (or a clear missing indication), heading count, and body word count. Pending page drafts show their display title and path with omitted or clearly indicated optional values without creating a file.
- All page information is derived in memory from the current notebook snapshot each time Properties opens and is refreshed after tag changes inside the dialog, so reopening reflects recent note, link, tag, rename, move, delete, and restore changes. It never creates a manifest, index, cache, or new front matter field and never modifies any note; marker-invalid, malformed, non-note, or unreadable Markdown files are skipped without preventing the dialog or its base properties from rendering.
- Page entries are keyboard- and pointer-activatable: activating one closes Properties and opens that page in Read view through the normal navigation flow, updating sidebar selection and history. The dialog uses accessible expander controls with accessible names, expanded-state exposure, logical focus order, and a scrolled content area for long pages.

## Example

This page is part of the documentation notebook, so open **Properties** from the Page Menu or its sidebar row to see the capability in action: the page has tags, timestamps, outgoing documentation links under **See Also**, and backlinks from other documentation pages under **What Links Here**. Because documentation pages share tags such as `documentation`, they also appear under **Related Pages**.

See also: [Reading and Editing Pages](reading-and-editing.md), [Links](links.md), and [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
