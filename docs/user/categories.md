# 🏷️ Categories

:::{admonition} ⚡ TL;DR
Add a `categories` list to a page's front matter. Cartapacio groups pages by
category, ignoring case, and lets you browse a category from Page Information, a
compact footer under the page, the **Categories** menu, or a search filter.
:::

## ✍️ Adding a category

Add one or more category names to the existing front matter:

```yaml
---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
categories: [Science, History]
---
```

A single string also works: `categories: Science`.

Category names ignore case. A page that says `Science` and a page that says
`science` appear in the same category. The spelling shown in the category views
comes from the alphabetically first page, so every reader sees the same name.

A category exists only while at least one page uses it. Removing the last page
removes the category instead of leaving an empty group.

## 🧭 Browsing a category

There are four ways to reach a category:

1. **Page Information** shows the page's categories as clickable chips.
2. The rendered page shows a compact category footer with the same chips.
3. The main menu has a **Categories** entry that lists every category and its
   page count. Choose a category to see its pages.
4. Search results have a **Category** filter when the vault has any categories.

All of these open pages through the normal navigation path, so Back and Forward
work as usual. Category views are built in the application: they never create
files in the Wiki Folder.

:::{admonition} 🔄 Edits refresh the views
Saving a page updates its categories immediately. Moving or deleting a page
rebuilds the category list, and an external edit is picked up when the page
reloads.
:::

:::{admonition} 📌 Remember
Categories are optional. Pages without them work exactly as before and show no
category footer.
:::
