---
mime: application/x-cartapacio-note
title: Journal
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-17T12:00:00+00:00
tags:
  - documentation
  - user-guide
---

# Journal

- The Journal is a shell plugin enabled by default. Open **Today’s Journal** (`Ctrl+J`) or **Journal for Date…** from the main menu while it is active; both menu items expose unique access keys in the main menu.
- Entries are ordinary pages at `<journal folder>/YYYY/MM/YYYY-MM-DD.md` with managed timestamps; the folder defaults to `Journal`. Configure another relative folder with `[journal] folder` in `cartapacio.toml` or the **Journal Folder** chooser in **Notebook Settings**. The year, month, and date layout is preserved and missing folders are created as needed.
- When the configured journal folder is invalid or inside an ignored folder, a warning appears and the default `Journal` folder is used.
- Journal entries appear in the sidebar under their configured journal folder's year and month sections and behave like any other page for reading, editing, renaming, moving, deleting, and undo.
- Use the **Journal Calendar** toggle in the sidebar header to replace the page tree with a month calendar. **Previous Month** and **Next Month** move the displayed month; days with an existing canonical entry show a non-color marker and accessible entry status, while days without entries remain unmarked.
- Selecting a calendar day opens its existing entry unchanged in Read view or creates the missing entry in Edit view at the configured journal path with managed front matter and an available [page template](notebooks.md). The calendar stays visible and refreshes its marks after creation or notebook reloads. Marks follow canonical `<journal folder>/YYYY/MM/YYYY-MM-DD.md` files, so renamed or moved pages are not marked.
- Newly created journal entries open in Edit view with a leading body H1 matching their visible date title; existing entries open in Read view. A configured [page template](notebooks.md) appends its body below the date heading for new entries, while existing entries keep their bytes untouched.
- Disabling **Journal** in **Notebook Settings** or setting `[plugins] journal = false` in `cartapacio.toml` immediately hides the journal menu items, `Ctrl+J`, and the sidebar calendar toggle and restores the page tree if the calendar was displayed. Journal entries remain ordinary pages, the `[journal] folder` setting still works, and note bytes are never changed by toggling the plugin.

See also: [Notebooks](notebooks.md), [Preferences, Capabilities, and Plugins](preferences-and-plugins.md), [Reading and Editing Pages](reading-and-editing.md), and [Note Format](../note-format.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
