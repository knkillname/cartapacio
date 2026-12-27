---
mime: application/x-cartapacio-note
title: Table of Contents
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-27T01:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Table of Contents

- **Table of Contents** is enabled by default and shows a collapsible **Contents** side panel on the right side of the Read view when the page has headings with extractable text and the capability is enabled. Disable it for the active notebook in **Notebook Settings** to remove the panel and its header toggle.
- Toggle the header **Table of Contents** button or press `F9` to show or hide the panel; the header tooltip advertises `F9` while its accessible name stays `Table of Contents`. The panel visibility persists app-wide in `state.conf` as `toc_open` (defaulting to visible when missing or malformed) and is saved immediately on an explicit toggle, across every notebook. Toggling panel visibility never changes the `toc` capability preference in app preferences or notebook overrides.
- Pages without headings, the disabled capability, Edit view, Resources mode, and the Tasks view only hide the panel and its toggle transiently; they never overwrite the stored `toc_open` value, so restoring the previous condition restores the visibility you chose. In those contexts `F9` has no effect. The Contents is not embedded in the Markdown body or rendered as a page extra above or below it.
- Contents switches to an overlay at or below `900sp` while the left sidebar stays visible, so reading width remains comfortable at medium window sizes. The left sidebar keeps its own compact collapse at or below `720sp`. Above `900sp` both panes sit beside the Read content; between `721sp` and `900sp` the sidebar remains visible while Contents overlays the content; at `720sp` or below both panes behave as compact overlays.
- The responsive flex/grid split layout keeps automatic, non-draggable widths (`220..300` px for Contents), and the Read column keeps its maximum measure width for comfortable lines.
- Entries follow document order, include a leading body H1, indent by heading level, keep duplicate headings distinct, and omit headings with no extractable text and heading-like lines inside code blocks.
- Activating an entry with a pointer click or Return/Space scrolls and focuses the matching heading without changing page selection or navigation history. The panel scrolls independently from the Markdown Read view.

## Example

The headings on this page—including **Example** and the subheading below—populate the right-hand Contents panel.

### Heading levels

Open this page in Read view, toggle **Table of Contents** in the header bar or press `F9`, and activate an entry to scroll and focus the matching heading. The indentation of an entry reflects its heading level, and duplicate headings remain separate entries.

See also: [Reading and Editing Pages](reading-and-editing.md) and [Preferences, Capabilities, and Plugins](preferences-and-plugins.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
