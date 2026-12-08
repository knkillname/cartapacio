# Design

## Context

See `proposal.md`. `PageMetadata.categories` already validates the front-matter
list and deduplicates within a page. The window owns the scanned `VaultTree` and
builds `LinkGraph` and `NavigationIndex` when a vault loads. Search returns
`SearchResult` values with slugs, and the preview is a JavaScript-free WebKit
view with an app-owned widget host below it.

## Goals / Non-Goals

**Goals:**

- One deterministic, case-insensitive category index.
- Small surfaces that reuse the existing navigation path.
- No files written into the vault for category views.
- Search filtering that never changes the stored index.

**Non-Goals:**

- Hierarchical or hidden categories.
- Renaming a category across every page.
- A unified Special pages surface (change 12 owns that).

## Decisions

### 1. `CategoryIndex` is GTK-free and owns grouping

`cartapacio.domain.pages.categories.CategoryIndex` stores claims as
`normalized key -> page slug -> spelling`. Normalization collapses whitespace
and case-folds. After each change it recomputes:

- the display spelling from the alphabetically first claiming slug,
- the page list sorted by slug,
- the category list sorted by display name.

Because the display name is recomputed from claims, updating a page that sorts
before the previous owner changes the spelling predictably. A category exists
only when at least one page claims it, so there are no zero-count groups.
`update_page` replaces one page's claims and `remove_page` drops them.

### 2. Chips are a reusable widget

`CategoryChips` owns a horizontal list of `Gtk.Button` pills and one callback.
Page Information appends it to the Categories row as a suffix while keeping the
existing joined subtitle. The preview appends a compact footer below the widget
host and hides it when no categories are present.

### 3. The browser is an application dialog

`CategoryBrowserDialog` lists categories with counts. Selecting a category
replaces the dialog content with a back button and the page list. Activating a
page calls the supplied `open` callback, which uses `CartapacioWindow.open_key`.
The dialog never writes into the vault, so change 12 can later replace it with a
unified Special pages surface.

### 4. The window owns the index lifecycle

`set_vault` builds `CategoryIndex` from the scanned pages. Autosave and external
reload call `update_page`; moves and deletes already rescan the vault. The same
refresh updates the search filter choices.

### 5. Search filters client-side

The SQLite index remains text-only. The search surface caches the last result
tuple and the current category key, then filters those results when the category
changes. This keeps the search index disposable and makes the filter reversible.

## Risks / Trade-offs

- [Category chips duplicate the joined metadata text] → The text remains for
  accessibility and existing tests; the chips add the action.
- [Client-side filtering must survive new searches] → Each search stores its
  full result set before applying the current filter.
- [A category can disappear while the dialog is open] → The dialog is built from
  a snapshot; a later open shows the new index.
- [Search filter resets during autosave] → Preserve the selected key by
  normalized key when rebuilding the dropdown.
