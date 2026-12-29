---
mime: application/x-cartapacio-note
title: Note Format
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-28T23:45:00+00:00
tags:
  - documentation
  - note-format
---

# Note Format

Each Cartapacio note is a UTF-8 `.md` file whose YAML front matter carries the required marker `mime: application/x-cartapacio-note`:

```markdown
---
mime: application/x-cartapacio-note
title: Welcome
created: 2026-12-14T10:00:00+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - ideas
---

# Welcome

Body text.
```

- Managed fields are `mime`, `title`, `created`, and `updated` (RFC 3339). The marker `mime: application/x-cartapacio-note` is validated on read and written canonically on save; files without the exact marker are not Cartapacio notes. `title` is written only when a page has a non-empty title; untitled pages omit it. `created` is kept and `updated` is refreshed on explicit save.
- Plain Markdown files without front matter, files with a missing or different `mime` value, and files with malformed YAML or invalid managed fields are not Cartapacio notes. They are never loaded as pages or overwritten: inside a page bundle they are treated as assets opened by the operating system, and outside any bundle they are ignored untouched.
- Newly created pages from page or journal creation flows begin their Markdown body with a level-one heading using the visible title or placeholder ID (for example `# Welcome` or `# Unnamed Page 1`), followed by the body. Renaming updates the filename and YAML `title` without rewriting that heading. Existing note files and pending or missing-link drafts materialized on explicit save keep their body unchanged and are not retrofitted with an automatic heading.
- Page `X` is a bundle: sibling content file `X.md` plus optional folder `X/`. Everything inside `X/` belongs to `X` as assets and subpages unless a marker-valid `.md` file defines a subpage with its own `<Subname>/` bundle; asset folders without pages are transparent and owned by the nearest page. Intermediate directories containing descendant pages without a sibling `.md` file appear as pending pages, while files outside page bundles remain unmanaged and untouched.
- `tags` is recognized as an editable list of string tags when it is a YAML sequence of strings; other `tags` shapes are preserved untouched.
- Unknown YAML keys and values are preserved; comments and scalar formatting may be reserialized. The optional Productivity plugin reads a `productivity` mapping with `outcome` and `status` (`active`, `someday`, or `done`) on project notes and locale-neutral inline task annotations such as `#ctx/phone`, `#time/15m`, `#energy/high`, `#waiting`, `#follow/YYYY-MM-DD`, and `#scheduled/YYYY-MM-DD`; these values remain ordinary Markdown and are not a separate storage format.
- Existing note saves replace the file through a sibling temporary file, preserve the original permission bits, and flush both file data and parent directory metadata before reporting success. Failed saves remove temporary artifacts and leave the original note unchanged.
- Markdown follows strict CommonMark with baseline task lists. CamelCase words remain plain text. The default-enabled **Tables** capability adds GitHub-style pipe tables in Read view, and the default-enabled **GitHub Markdown** notebook plugin adds GitHub alerts, footnotes, strikethrough, autolink literals, sanitized safe HTML, and offline emoji shortcodes in Read view. Disabling **GitHub Markdown** leaves GitHub-only syntax as ordinary Markdown or literal text and bare URLs non-interactive; disabling **Tables** leaves pipe-table source as ordinary paragraph text. Edit view always shows the raw Markdown source unchanged.
- Read view renders only the Markdown body with no separate static title heading; sidebar labels and the window title still use the resolved display title, and Edit view keeps its inline title field.

The pages in this documentation notebook follow this format: each carries `mime: application/x-cartapacio-note` plus `title`, `created`, `updated`, and `tags` in YAML front matter, and starts with a level-one heading matching its title.

See also: [Reading and Editing Pages](user-guide/reading-and-editing.md) and [Page Information](user-guide/page-information.md).

Back to the [Cartapacio Documentation](home.md).
