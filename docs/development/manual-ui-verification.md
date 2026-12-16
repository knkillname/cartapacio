---
title: Manual UI Verification
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T18:11:54+00:00
tags:
  - documentation
  - development
---

# Manual UI Verification

Some GTK interactions depend on the host compositor, theme, and accessibility stack. When changing **Preferences**, **Properties**, or the **Table of Contents** side panel, run `GSK_RENDERER=cairo cargo run` and verify:

- **Preferences:** toggling capabilities updates the open Read view immediately; opening Properties afterwards reflects the new capability state and Page Information sections without restarting or modifying notes.
- **Properties:** opening from the Page Menu targets the open page, while every sidebar context-menu entry targets the clicked page without changing the open editor, selection, or history. Focus starts on the Tags field, Esc closes the dialog, Return/Space on page entries closes it and opens the target page, and editing tags refreshes related pages and Page Facts without losing tag focus. Implicit directory pages show empty tags and timestamps, and adding a tag creates their content file.
- **Table of Contents side panel:** with headings and the capability enabled, the right-hand panel and header toggle appear; toggling hides or shows the panel with its pressed state exposed, pointer clicks and Return/Space on entries scroll and focus the matching heading (including duplicate headings), and long lists scroll independently. Pages without headings, the disabled capability, and Edit view hide both the panel and its toggle while Edit remains raw Markdown.
- **Read-view typography:** open a page containing H1–H6 headings, long paragraphs, strong and emphasized text, inline and fenced code, a multi-paragraph block quote, nested lists, a link, a thematic break, inline and display math, and a Mermaid diagram. Verify the reading measure stays comfortable with generous margins in a wide window and shrinks without clipping to the right in a narrow window while Edit retains a wider source width. Confirm headings form distinct size steps, deep headings differ by weight or ink, emphasis is true italic only when available and never synthetic, inline code uses a subtle inline surface while code blocks render one rectangular surface around the whole block with inset text, quotes show an inset left rule, list markers use secondary ink with hanging indentation, links stay underlined, and thematic breaks render as horizontal rules rather than repeated characters. Confirm inline math shares the surrounding text baseline, display math is centered, and Mermaid labels use the active system UI font family. Repeat in light, dark, high-contrast, and large-text states, confirming math, Mermaid diagrams, tags, and backgrounds refresh without restarting and that high-contrast keeps non-color cues readable.
- **Accessibility:** repeat the checks with high-contrast mode and large text enabled, confirming focus indicators, indentation, labels, and contrast remain readable.

See also: [Reading and Editing Pages](../user-guide/reading-and-editing.md), [Table of Contents](../user-guide/table-of-contents.md), [Page Information](../user-guide/page-information.md), and [Verification](verification.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
