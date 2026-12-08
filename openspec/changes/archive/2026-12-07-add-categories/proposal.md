# Proposal

## Why

Pages can already declare categories in their front matter, but nothing groups
them. Readers cannot browse every page in a category, jump to a category from a
page, or narrow search results by category. The metadata is stored and
searchable, so the missing piece is a deterministic category index and small
surfaces that use it.

## What Changes

- Build a GTK-free category index from the pages in the vault.
- Group category names case-insensitively while displaying a stable first
  spelling.
- Show clickable category chips in Page Information.
- Show a compact category footer below the rendered page.
- Add a category list and a per-category page list in an application dialog,
  without writing files into the vault.
- Add a category filter to the search results.
- Refresh categories after edits, moves, deletes, and external reloads.
- Handle empty, duplicate, and unknown categories deterministically.

## Capabilities

### New Capabilities

- `categories`: Case-insensitive category grouping, deterministic naming, a
  browsable category surface, page chips and footer, and a search filter.

### Modified Capabilities

None. The existing `page-metadata` contract already validates the `categories`
field; this change only consumes it.

## Impact

- `src/cartapacio/domain/pages/categories.py`: the category index.
- `src/cartapacio/categorychips.py`: reusable chip buttons.
- `src/cartapacio/categorydialog.py`: category list and per-category page list.
- `src/cartapacio/preview/view.py`: compact footer under the preview.
- `src/cartapacio/pageinfodialog.py`: category chips in Page Information.
- `src/cartapacio/window.py`: index lifecycle, chips, dialog action, and search
  filter.
- Tests and documentation.
- No new dependency, no schema change, and no generated vault files.
