# Proposal

## Why

The link graph and category index already know which pages exist, which links
are missing, which pages have no inbound links, and which categories are in use.
Readers can only reach that information through separate surfaces or the
developer command line. A single Special pages surface should expose these
wiki-wide views without creating files in the vault.

## What Changes

- Add a GTK-free snapshot that exposes All pages, Categories, Wanted pages,
  Orphaned pages, and Random page.
- Add a Special pages dialog with a view selector, deterministic lists, counts,
  and an explicit empty state for every view.
- Open every listed page through the existing window navigation.
- Reuse the category browser for category rows.
- Add a Random page action and keyboard shortcuts.
- Mark the surface stale when an index changes and let the reader refresh it.
- Add loading, empty, and stale states with accessible labels.

## Capabilities

### New Capabilities

- `special-pages`: Wiki-wide discovery views built from the pages, link graph,
  and category index, plus their dialog and navigation lifecycle.

### Modified Capabilities

None. The change consumes the link graph and category contracts without changing
them.

## Impact

- `src/cartapacio/domain/pages/special.py`: deterministic snapshot and random
  selection.
- `src/cartapacio/specialpagesdialog.py`: the Special pages surface.
- `src/cartapacio/window.py`: action, shortcut, lifecycle, and stale marking.
- Tests and documentation.
- No new dependency, no schema change, and no vault files.
