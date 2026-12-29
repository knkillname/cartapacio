---
mime: application/x-cartapacio-note
title: GitHub Markdown
created: 2026-12-28T23:45:00+00:00
updated: 2026-12-28T23:45:00+00:00
tags:
  - documentation
  - user-guide
---

# GitHub Markdown

- **GitHub Markdown** is a first-party, notebook-scoped shell plugin labeled **GitHub Markdown** and enabled by default. Enable or disable it for the active notebook in **Notebook Settings**; disabling it immediately restores ordinary Markdown and literal GitHub-only syntax without changing note bytes.
- While active, Read view renders GitHub Flavored Markdown strikethrough, autolink literals, footnotes, GitHub alerts, an allowlisted safe HTML subset, and bundled offline emoji shortcodes. Existing Tables, LaTeX Math, Mermaid Diagrams, Table of Contents, links, images, tasks, and Page Information continue to work in the same page and theme context.
- Raw HTML is sanitized without executing scripts, event handlers, styles, forms, frames, or embedded media, and no remote emoji map, image service, or network request is used. Edit view always shows the raw Markdown source unchanged.

## Live examples

~~This text is struck through~~ while this text stays normal.

Bare links such as https://example.com, www.example.com, and email addresses like docs@example.com become external links while the plugin is active; inside `code spans` they stay literal.

> [!NOTE]
> Alerts use localized titles, distinct icons, and structural borders in addition to color.

> [!TIP]
> Alert bodies render normal Markdown, including **bold text** and lists:
>
> - First item
> - Second item

> [!IMPORTANT]
> Important information stands out with a star icon and its own border treatment.

> [!WARNING]
> Warnings use a triangle icon and a dotted border cue.

> [!CAUTION]
> Cautions use an octagonal icon and a double border cue.

Footnotes render in first-reference order with keyboard-operable reference and back-reference controls[^first] and a second footnote[^second].

[^first]: The first footnote definition appears in the Footnotes section.
[^second]: Footnote definitions can contain block Markdown such as lists or **emphasis**.

<details open>
<summary>Safe HTML disclosure</summary>

Markdown **inside** an allowlisted `details` block renders normally with a native summary control.

</details>

Inline safe markup supports <kbd>Ctrl</kbd>, <mark>highlighted text</mark>, and <sub>subscript</sub> or <sup>superscript</sup>.

Emoji shortcodes use the bundled offline table: :sparkles: :rocket: :warning: — unknown tokens such as `:not_a_real_emoji:` and shortcodes inside code spans stay literal.

## Safe HTML fallback

Unsafe raw markup such as scripts, event-handler attributes, styles, forms, frames, media, or `javascript:` URLs is neutralized into escaped text or an allowed sanitized representation. When **GitHub Markdown** is disabled, alert markers remain visible in ordinary blockquotes, footnote syntax and emoji shortcodes remain literal, bare URLs stay non-interactive, and raw HTML is displayed as escaped text.

See also: [Preferences, Capabilities, and Plugins](preferences-and-plugins.md), [Note Format](../note-format.md), and [Tables](tables.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
