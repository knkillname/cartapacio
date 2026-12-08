# 📄 Page information and metadata

:::{admonition} ⚡ TL;DR
Open the page menu and choose **Page Information** to see a read-only summary of
the page: its title, creation and modification times, word count, headings,
metadata, and link counts. Metadata comes from the page front matter; the dialog
never edits it.
:::

## 🔎 What the dialog shows

**Page Information** groups the page facts and the optional metadata in one
read-only list:

| Value | Meaning |
| --- | --- |
| Title | First level-one heading, or the page name |
| Created | `created` from the front matter |
| Modified | Last filesystem modification time |
| Words | Words in the Markdown body outside fenced code |
| Headings | Number of headings and their text |
| Inbound Links | Pages that link to this page |
| Outbound Links | Internal links that start at this page |
| Description | Short summary from the front matter |
| Categories | Category names |
| Tags | Tag names |
| Aliases | Alternate names |
| Redirect | Canonical destination, when present |

A value that is not set shows **None** instead of an empty row.

## ✍️ Writing metadata

Add optional keys to the existing front matter. The required fields do not
change, and the page keeps schema version 1.

```yaml
---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "2026-01-01T00:00:00Z"
description: How the preview stays safe
categories: [Guides, Security]
tags: [preview, html]
aliases: [Preview safety]
toc: true
redirect: Guides/Preview.md
---
```

- `description` and `redirect` are single text values.
- `categories`, `tags`, and `aliases` accept one text value or a list. Duplicate
  names are collapsed case-insensitively and keep their first spelling.
- `toc` accepts only `true` or `false`.

## ⚠️ When a value is invalid

An invalid optional value never rejects the page. Cartapacio ignores the bad
value, keeps the rest of the metadata, and adds a warning to **Page Information**
that names the field. For example, a numeric `description` is dropped and a
warning names `description`.

Unknown keys are left alone: they stay in the front matter exactly as written
and do not produce a warning.

:::{admonition} 📌 Remember
The front matter is the only place to edit metadata. Once you save the page the
new values appear in **Page Information** and in search results on the next
search.
:::

## 🔍 Metadata in search

Descriptions, categories, tags, aliases, and redirects are part of the page's
search text. A search can therefore find a page by a word that appears only in
its metadata.
