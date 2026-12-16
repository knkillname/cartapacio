---
title: Journal
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-16T06:18:51+00:00
tags:
  - documentation
  - user-guide
---

# Journal

- Open **Today's Journal** (`Ctrl+J`) or **Journal for Date…** from the main menu.
- Entries are ordinary pages at `<journal folder>/YYYY/MM/YYYY-MM-DD.md` with managed timestamps; the folder defaults to `Journal`. Configure another relative folder with `[journal] folder` in `cartapacio.toml` or the **Journal Folder** chooser in **Notebook Settings…**. The year, month, and date layout is preserved and missing folders are created as needed.
- When the configured journal folder is invalid or inside an ignored folder, a warning appears and the default `Journal` folder is used.
- Journal entries appear in the sidebar under their configured journal folder's year and month sections and behave like any other page for reading, editing, renaming, moving, deleting, and undo.
- Newly created journal entries open in Edit view with a leading body H1 matching their visible date title; existing entries open in Read view. A configured [page template](notebooks.md) appends its body below the date heading for new entries, while existing entries keep their bytes untouched.

See also: [Notebooks](notebooks.md), [Reading and Editing Pages](reading-and-editing.md), and [Note Format](../note-format.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
