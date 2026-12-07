# Design

## Context

See `proposal.md`. The scanner reports page namespaces, assets, and links, and
the window already rescans after structural changes. Deletion must move content
to the platform trash rather than unlinking it.

## Goals / Non-Goals

- **Goals:** trash-backed page/section deletion, consequence preview, destructive
  confirmation, search invalidation, tree refresh, toasts.
- **Non-Goals:** permanent deletion, undo, trash browsing, and watcher conflict
  handling.

## Decisions

### 1. Trash adapter imports Gio lazily

`TrashService.trash` imports `Gio` and `GLib` inside the method and calls
`Gio.File.trash(None)`. This keeps `filesystem_page_repository` importable
without `gi`, preserving the GTK-free boundary test, while still using the
platform trash at call time.

### 2. Repository trash primitives

`PageRepository.trash_page(slug)` trashes the page file when present and the
same-named namespace directory when present. `trash_section(path)` requires a
directory and trashes it. Both leave the rest of the vault untouched.

### 3. Deletion previews

`DeletePage`/`DeleteSection` scan the tree, collect the target pages, assets,
and directories recursively, and count managed links whose resolved target is
one of those pages, assets, or directories. The preview returns a
`DeletionSummary`; execution computes it again before trashing, so the
confirmation and the action agree.

### 4. Destructive confirmation

`Adw.AlertDialog` shows the target name and the page/attachment/link counts. It
adds Cancel and a Delete response with `Adw.ResponseAppearance.DESTRUCTIVE`,
sets Cancel as the close and default response, and only executes when the
response is `delete`.

### 5. Refresh and search

After a successful deletion the window rescans with `set_vault`, clears the
lazy search index so the next query rebuilds without deleted pages, navigates to
the parent section or no-selection state, and shows the deletion toast.

### 6. Type-specific actions

`win.delete-page` is a no-op for sections and empty selections;
`win.delete-section` is a no-op for pages. The existing page and section menus
reach these actions.

## Risks / Trade-offs

- **Trash availability** → A `GLib.Error` becomes an `OSError` and the content
  stays in place; the dialog can be retried.
- **Link counting scans every page** → Vaults are small; a later index could
  speed it up.
- **No undo** → Trash is the recovery path; Change 36 can add in-app undo.
- **Search index invalidation** → Simple and correct; the next search rebuilds.

## Migration Plan

No data migration. Additive services, repository methods, and UI.
