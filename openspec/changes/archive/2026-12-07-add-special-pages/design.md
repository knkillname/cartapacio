# Design

## Context

See `proposal.md`. `LinkGraph` already exposes `pages`, `wanted_pages`, and
`orphaned_pages`. `CategoryIndex` exposes grouped categories and page counts.
The window owns both, rebuilds them on vault load, updates them on save, and
navigates through `open_key`. The category browser already implements the
per-category page list.

## Goals / Non-Goals

**Goals:**

- One deterministic snapshot and one dialog for wiki-wide discovery.
- Reuse existing navigation and category surfaces.
- Explicit empty, loading, and stale states.
- No files written into the vault.

**Non-Goals:**

- Recent changes, page history, diffs, accounts, or moderation.
- Editing or creating wanted pages from the surface.
- A second link graph or category implementation.

## Decisions

### 1. `SpecialPages` is a GTK-free snapshot

`cartapacio.domain.pages.special.SpecialPages` takes supported pages, a
`LinkGraph`, and a `CategoryIndex`. It filters pages to supported ones, keeps
graph ordering, and exposes:

- `all_pages`: supported graph pages,
- `categories`: the category index groups,
- `wanted_pages`: graph wanted paths whose sources include a supported page,
- `orphaned_pages`: supported graph orphans,
- `random_page(chooser)`: one page or none.

Random selection uses `secrets.choice` by default. Tests inject a chooser so the
result is deterministic. Because the candidate tuple comes from the supported
page list, ignored files and unsupported pages can never be chosen.

### 2. One dialog, five views

`SpecialPagesDialog` is an `Adw.Dialog` with a `Gtk.DropDown` view selector and
a `Gtk.Stack`. Each view owns a small list/empty stack. The dropdown labels
include counts. The dialog rebuilds its views from a new snapshot when refreshed
and preserves the selected view by key.

Rows use `Adw.ActionRow`. Page and category rows connect `activated` so both
pointer input and programmatic activation navigate. Wanted rows are not
activatable because the target does not exist.

### 3. Random is both a view and an action

The Random view shows the chosen page and a button to open it plus a button to
pick another. The window also exposes `win.random-page` so the reader can jump
directly. Both paths use `SpecialPages.random_page` and `open_key`.

### 4. Stale marking belongs to the window

`_after_autosave_saved` and `_reload_current_page` already update the graph and
category index. When the Special pages dialog is open, they call `mark_stale()`.
The dialog shows an `Adw.Banner` with a refresh button. Refreshing shows the
loading stack child, builds a fresh snapshot from the current indexes on the next
idle turn, and clears the banner.

### 5. Shortcuts

`win.special-pages` uses `<Control><Shift>p` and `win.random-page` uses
`<Control><Shift>r`. Both appear in the shortcuts dialog under Navigation.

## Risks / Trade-offs

- [A dialog snapshot can lag behind edits] → The stale banner and refresh keep
  the lag visible and recoverable.
- [Category rows could duplicate the category browser] → The Categories view
  delegates to the existing browser instead of reimplementing page lists.
- [Wanted rows have no page to open] → They remain readable but not activatable
  and show their sources.
- [Random selection is nondeterministic] → The chooser is injectable and the
  candidate set is deterministic and supported-only.
