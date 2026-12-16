---
title: Note Format
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - documentation
  - note-format
---

# Note Format

Each note is a UTF-8 `.md` file with optional YAML front matter:

```markdown
---
title: Welcome
created: 2026-12-14T10:00:00+00:00
updated: 2026-12-16T05:13:09+00:00
tags:
  - ideas
---

# Welcome

Body text.
```

- Managed fields are `title`, `created`, and `updated` (RFC 3339). `title` is written only when a page has a non-empty title; untitled pages omit it. `created` is kept and `updated` is refreshed on save.
- Newly created pages from page or journal creation flows begin their Markdown body with a level-one heading using the visible title or placeholder ID (for example `# Welcome` or `# Unnamed Page 1`), followed by the body. Renaming updates the filename and YAML `title` without rewriting that heading. Existing note files and implicit directory drafts materialized on first save keep their body unchanged and are not retrofitted with an automatic heading.
- `tags` is recognized as an editable list of string tags when it is a YAML sequence of strings; other `tags` shapes are preserved untouched.
- Unknown YAML keys and values are preserved; comments and scalar formatting may be reserialized.
- A plain `.md` file without front matter loads with its file stem as the title and is rewritten with managed front matter only when saved.
- Malformed YAML or invalid managed fields produce an error and never overwrite the file.
- Markdown follows strict CommonMark. CamelCase words and bare URLs remain plain text.
- Read view renders only the Markdown body with no separate static title heading; sidebar labels and the window title still use the resolved display title, and Edit view keeps its inline title field.

The pages in this documentation notebook follow this format: each has YAML front matter with `title`, `created`, `updated`, and `tags`, and starts with a level-one heading matching its title.

See also: [Reading and Editing Pages](user-guide/reading-and-editing.md) and [Page Information](user-guide/page-information.md).

Back to the [Cartapacio Documentation](home.md).
