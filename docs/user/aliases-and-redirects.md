# 🔀 Aliases and redirects

:::{admonition} ⚡ TL;DR
Use `aliases` to give a page extra names that links can use, ignoring case. Use
`redirect` to point an old page at its canonical target. Cartapacio follows
aliases and redirects, reports duplicate aliases and broken redirects, and never
rewrites the page source.
:::

## 🏷️ Alternate names with aliases

Add one or more aliases to the front matter:

```yaml
---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
aliases: [Start, Home]
---
```

A normal Markdown link can then use the alias:

```markdown
[Getting started](Start.md)
```

Matching ignores case, an optional `.md`, a leading `./`, trailing slashes, and
repeated spaces. A link from inside a section can use just the alias name. Real
pages, attachments, and folders always win over an alias with the same name.

If two pages claim the same alias, the alphabetically first page wins. Both
pages show a warning in **Page Information**, and the developer command line
lists the collision.

## 🧭 Sending an old page to a new one

Add a redirect to the old page:

```yaml
redirect: Guides/Getting Started.md
```

The target may be a real page or an alias. When the redirect page opens,
Cartapacio shows the target instead and adds only the target to your Back
history. Chains of redirects are followed to the final page.

:::{admonition} ⚠️ Loops and missing targets
A redirect that points at itself, repeats a page, leaves the Wiki Folder, or
names a missing page stops with an error. The page you were reading stays open.
:::

:::{admonition} ✏️ Editing a redirect
Because opening a redirect shows its target, change or remove the redirect by
editing the old page's front matter with a text editor. The file remains an
ordinary supported page.
:::

## 📄 Where to see the details

- **Page Information** shows the aliases and redirect value, plus a **Link
  Warnings** group for alias collisions and redirect problems.
- **What Links Here** shows an "Also known as" line with the page's aliases.
- `hatch run python -m cartapacio.debug aliases --vault PATH` prints alias
  targets, collisions, redirects, and redirect problems in a stable order.

:::{admonition} 📌 Remember
Aliases and redirects come from the same schema version 1 front matter. Unknown
keys and the exact original header are preserved.
:::
