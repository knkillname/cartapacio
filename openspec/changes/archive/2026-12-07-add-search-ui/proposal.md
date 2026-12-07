# Proposal

## Why

The search index is implemented but the reader cannot reach it. Users need
global, live search with clear results, a no-results state, and navigation back
to the page they were reading.

## What Changes

- Add a `Gtk.SearchBar` and `Gtk.SearchEntry` below the content header.
- Open search from the search button and `Ctrl+F`; close it with `Esc`.
- Run debounced, live queries against the existing SQLite FTS index.
- Show title, breadcrumb, and snippet for each result with bold match
  highlighting.
- Show an `Adw.StatusPage` with "No Results for “term”" when nothing matches.
- Open a page from a selected result or Enter and close search.
- Restore the content shown before search when it closes or the query clears.
- Build the search index lazily on first use and keep it outside the vault.
- Leave editor input untouched: search only starts from explicit actions.

## Capabilities

### New Capabilities

- `search-ui`: search entry, debounced results, result presentation, and
  navigation lifecycle.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` gains a search bar, results stack, lazy index, and search
  lifecycle methods.
- New UI tests with an isolated XDG cache.
- No new dependency.
