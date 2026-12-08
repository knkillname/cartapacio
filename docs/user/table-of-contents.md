# 🪧 Table of contents

:::{admonition} ⚡ TL;DR
Add `toc: true` to a page's front matter to get a contents list from its
headings. Without that switch, the page looks exactly as before.
:::

## 📄 Turn it on

Add the optional key to the existing YAML front matter:

```yaml
---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
toc: true
---
```

The contents block appears at the top of the rendered page. It links to stable
anchors for each heading, and following a link scrolls the preview to that
section on the same page. The Markdown body and the editor text never gain the
generated navigation.

## 🧭 How it behaves

| Situation | Result |
| --- | --- |
| `toc: true` | A contents list is generated from the headings |
| No `toc` key | No contents list |
| `toc: false` | No contents list |
| Duplicate headings | Each heading gets a distinct anchor |

Heading levels are reflected in the list indentation. The list is a navigation
landmark with a label, and a skip link reaches the main content. Every link is
keyboard reachable.

:::{admonition} 💡 Tip
Use clear, unique heading text. Duplicate headings still work, but distinct text
makes the contents easier to scan.
:::

:::{admonition} 📌 Remember
The table of contents is generated at preview time. It is not part of the page
source, so it never appears in search or in another Markdown editor.
:::
