# Tasks

## 1. Search UI structure

- [x] 1.1 Add the search bar as a top bar below the content header with a `Gtk.SearchEntry`; verify the bar toggles and the entry focuses.
- [x] 1.2 Add the search results stack with a `Gtk.ListBox` and a no-results `Adw.StatusPage`; verify both states.
- [x] 1.3 Build result rows with title, breadcrumb, and snippet; verify nested result presentation.

## 2. Query lifecycle

- [x] 2.1 Add the lazy `SqliteSearchIndex` rebuild from stored pages; verify the index is created only on first search and stays outside the vault.
- [x] 2.2 Add 150 ms debounced queries and empty-query restoration; verify the latest query runs and clearing restores content.
- [x] 2.3 Add match highlighting; verify query words are emphasised after escaping.

## 3. Open, close, and activate

- [x] 3.1 Wire the search action, header button, `Ctrl+F`, Enter, and `Esc`; verify each entry point.
- [x] 3.2 Open results, close search, and restore the previous content state; verify section/page/no-selection restoration.
- [x] 3.3 Activate a result through navigation history; verify the page opens and search closes.
- [x] 3.4 Keep editor input untouched; verify searching while editing does not change the buffer.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_search.py` with a temporary XDG cache; verify lifecycle, results, no-results, activation, restoration, and editor safety.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
