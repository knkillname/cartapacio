---
title: Manual UI Verification
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - documentation
  - development
---

# Manual UI Verification

Some GTK interactions depend on the host compositor, theme, and accessibility stack. When changing **Preferences**, **Properties**, or the **Table of Contents** side panel, run `GSK_RENDERER=cairo cargo run` and verify:

- **Preferences:** toggling capabilities updates the open Read view immediately; opening Properties afterwards reflects the new capability state and Page Information sections without restarting or modifying notes.
- **Properties:** opening from the Page Menu targets the open page, while every sidebar context-menu entry targets the clicked page without changing the open editor, selection, or history. Focus starts on the Tags field, Esc closes the dialog, Return/Space on page entries closes it and opens the target page, and editing tags refreshes related pages and Page Facts without losing tag focus. Implicit directory pages show empty tags and timestamps, and adding a tag creates their content file.
- **Table of Contents side panel:** with headings and the capability enabled, the right-hand panel and header toggle appear; toggling hides or shows the panel with its pressed state exposed, pointer clicks and Return/Space on entries scroll and focus the matching heading (including duplicate headings), and long lists scroll independently. Pages without headings, the disabled capability, and Edit view hide both the panel and its toggle while Edit remains raw Markdown.
- **Accessibility:** repeat the checks with high-contrast mode and large text enabled, confirming focus indicators, indentation, labels, and contrast remain readable.

See also: [Table of Contents](../user-guide/table-of-contents.md), [Page Information](../user-guide/page-information.md), and [Verification](verification.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
