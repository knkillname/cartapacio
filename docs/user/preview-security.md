# 🔒 Preview security

:::{admonition} ⚡ TL;DR
The preview renders your Markdown but cannot run scripts or load remote
resources. Raw HTML stays readable and inert, and pages from a newer Cartapacio
version open read-only.
:::

## 🛡️ What the preview allows

| Content | Behavior |
| --- | --- |
| Markdown text | Rendered with CommonMark and GFM features |
| Tables and task lists | Rendered in the page |
| Fenced code | Displayed with syntax highlighting |
| Built-in plugin output | Rendered as inert HTML inside the page |
| Equations | Converted to MathML without scripts or remote fonts |
| Rich widgets | An inline inert preview; the live widget opens in a separate app-owned view |
| Mermaid diagrams | An inline inert image; the bundled engine renders it offline and runs live only on **Expand** |
| Local images | Loaded from the Wiki Folder |
| Inline data images | Rendered without network access |
| Page links | Opened inside Cartapacio |
| Web and mail links | Handed to the default application |

## 🚫 What the preview blocks

- JavaScript and JavaScript markup.
- Remote scripts, styles, fonts, and forms.
- Framing and navigation away from the page.
- Any resource that is not a local file or an inline data image.

:::{warning}
Do not treat the preview as a general-purpose web browser. It is a Markdown
reader with a deliberately narrow security boundary.
:::

## 🧩 Raw HTML and newer pages

Raw HTML is rendered as markup, but scripts cannot execute because JavaScript
is disabled and the content policy blocks them.

Built-in plugins can claim an existing fenced info string or an existing raw HTML
class, but they cannot add Markdown syntax, enable scripts, change the content
policy, or load remote assets. A failing plugin shows a small inline warning
instead of hiding the rest of the page.

A page written by a newer version of Cartapacio stays readable. Editing is
disabled so an older application cannot damage a format it does not understand.

:::{admonition} 🔍 In detail
The preview uses a strict content security policy with `default-src 'none'`.
Only local `file:` and `data:` images are allowed. Remote scripts, styles,
fonts, forms, and navigation are blocked. External HTTP, HTTPS, and mail links
are passed to the default application instead of being followed inside the
preview.
:::

:::{admonition} 💡 Tip
If a page looks incomplete in the preview, switch to edit mode to check for raw
HTML or Markdown that the preview intentionally does not execute.
:::

:::{admonition} 📌 Remember
The security boundary protects the application from page content. It does not
replace backups, file permissions, or version control for your notes.
:::
