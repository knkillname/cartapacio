# 🪧 Table of contents internals

:::{admonition} ⚡ TL;DR
`cartapacio.plugins.toc` uses a heading decorator for anchors and a document
decorator for the generated navigation. The renderer owns heading collection and
anchor deduplication.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `PageHeader.toc` | Optional boolean from existing front matter |
| `TocHeadingDecorator` | Add `id` anchors when the TOC is active |
| `TocDocumentDecorator` | Prepend the labelled navigation block |
| `TocPlugin` | Manifest, contributions, and TOC styles |

The plugin is GTK-free and ships enabled by default.

## 🔗 Heading collection

The renderer walks heading-open tokens, computes a slug from the heading text,
and adds a numeric suffix when needed. It passes the anchor to heading
decorators through `Heading.anchor` and collects the final headings in
`PluginContext.headings`.

The TOC heading decorator only adds an `id` when `toc_requested` is true. The
document decorator only prepends the nav when the same switch is true.

## 🔗 Following an entry

TOC links are fragment-only links such as `#rules-of-the-new-library`. The
preview resolves them against the current document URI. When the target only
changes the fragment, `PreviewView` lets WebKit scroll the existing document
instead of routing the link as a local page. Other link clicks remain
sandboxed and go through the internal, external, or widget dispatchers.

## 🧩 Document decorators

`DocumentDecorator` is a plugin contribution that receives the rendered content
and the final context. It returns content with generated page furniture. The
Markdown body is not changed. Decorator failures are isolated by the host and
leave the previous content intact.

## ♿ Accessibility

The generated block includes:

- a `<nav>` landmark labelled by its heading
- a skip link to `#main-content`
- keyboard-focusable links
- level classes for indentation

## 🧪 Tests

```console
hatch test -- tests/unit/test_table_of_contents.py tests/ui/test_table_of_contents.py
```

:::{admonition} 📌 Remember
Keep headings and anchors generated from the same collected list; otherwise the
contents can point at anchors the page does not have.
:::
