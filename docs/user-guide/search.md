---
mime: application/x-cartapacio-note
title: Search
created: 2026-12-19T12:30:00+00:00
updated: 2026-12-19T12:30:00+00:00
tags:
  - documentation
  - user-guide
---

# Search

- While a notebook is open in Read, Resources, or Tasks view, the content header shows a `Search Pages` toggle button with the `system-search-symbolic` icon; the button is hidden in Edit view to keep the editing header focused on **Done**, while `Ctrl+F` remains available. Activating the button or pressing `Ctrl+F` reveals a `GtkSearchBar` directly beneath the content header and focuses its entry; the button stays pressed while search is open. Pressing `Esc`, clearing and closing the search bar, or toggling the button off closes search and restores the Read, Edit, Resources, or Tasks view and selection that were active before.
- Search is available from Read, Edit, Resources, and Tasks and is always global across the active notebook, regardless of the current page, sidebar branch, journal calendar, or collapsed folders. Entering search from Edit flushes pending changes first; if saving fails, Edit stays open with its save banner and search does not open. Search is unavailable when no notebook is open.
- Typing updates results live as the query changes. Search matches page display titles and marker-valid bodies with case-insensitive, accent-insensitive substring matching and multi-token queries where every token must match in any order; small one- or two-character typos are tolerated through bounded approximate matching. Results rank title exact, title prefix, title substring, body, and approximate matches in that order with a deterministic normalized title and notebook-relative path tiebreak.
- Results appear in the main content view in a dynamic accessible list, not in the sidebar, and stream in incrementally as pages are scanned. Each row shows the display title, notebook-relative path, and a short single-line body snippet when a body match exists. Empty searches show search guidance, in-progress searches show a symbolic searching placeholder, and queries with no matches show the symbolic `No Results` placeholder with guidance.
- Pending directory pages match by their visible title and open as Edit drafts without creating a `.md` file. Activating an existing marker-valid page result closes search, opens the page in Read view, selects it in the sidebar, and records it in navigation history; activating a pending result closes search and opens the Edit draft. Results work with pointer clicks, arrow-key navigation, and `Return`, and expose complete accessible labels containing title, path, and snippet.
- Search is scoped to the active notebook and excludes ignored folders, hidden entries, symlinks, assets, unmanaged files, non-Cartapacio Markdown, and other notebooks. Searching never creates or modifies files inside the notebook and stores no search index there. Closing search, changing the query, switching notebooks, or changing ignored folders cancels or discards stale work, and page edits, renames, moves, and deletions refresh the active query so results reflect the current notebook.

See also: [Reading and Editing Pages](reading-and-editing.md), [Notebooks](notebooks.md), and [Resources](resources.md).

Back to the [User Guide](../user-guide.md) or [Cartapacio Documentation](../home.md).
