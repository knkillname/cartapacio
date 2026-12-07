# Design

## Context

See `proposal.md`. Change 14 provides the SQLite FTS index, Change 19 the
content header and history, and Change 21 the editor. Search must compose these
without disturbing editor input.

## Goals / Non-Goals

- **Goals:** search bar, live debounced queries, result presentation, no-results
  state, activation, restore, editor safety, lazy index.
- **Non-Goals:** search filters, saved searches, result pagination, and index
  maintenance from the file watcher.

## Decisions

### 1. Search bar is a second top bar

The content `Adw.ToolbarView` adds the header first and the `Gtk.SearchBar`
second, so the bar appears below the header. `Gtk.SearchBar` owns the
`Gtk.SearchEntry` through `set_child` and `connect_entry`.

### 2. Search results are a content state

The content stack gains a `search` state containing a `Gtk.Stack` with a
`Gtk.ListBox` results view and an `Adw.StatusPage` no-results view. The previous
content state name is saved when search opens and restored when it closes or
the query is cleared.

### 3. Lazy index rebuild

`set_vault` stores the scanned pages and clears any index. `open_search` calls
`_ensure_search_index`, which creates `SqliteSearchIndex` in the XDG cache and
rebuilds it from the stored pages on first use. Pages loaded without searching
never create cache files.

### 4. Debounced queries

`search-changed` cancels any pending timeout and schedules a 150 ms
`GLib.timeout_add`. `_run_search` queries the index and populates the result
rows. Empty text restores the previous content immediately.

### 5. Row presentation

Each result is a `Gtk.ListBoxRow` named by its slug, containing three labels:

- the title with markup,
- the parent path formatted as `Projects / Design`,
- a whitespace-normalised snippet.

`_highlight` escapes the text with `GLib.markup_escape_text`, extracts word
terms with a compiled Unicode pattern, and wraps case-insensitive matches in
`<b>`. Rows map their slug back to a `SearchResult` for activation.

### 6. Activation and restoration

Activating a row closes search first (restoring the old state), then navigates
to the page through the normal history path. Enter activates the first row.
`Esc` arrives as `stop-search`; clicking the close control arrives as
`notify::search-mode-enabled` becoming false. Both call `close_search`.

### 7. Editor safety

No global key handler starts search on typing. Only `Ctrl+F`, the header
button, and the explicit search action open it, so ordinary editor keystrokes
are never intercepted.

## Risks / Trade-offs

- **Full index rebuild on first search** → Simple and correct; incremental
  watcher updates can be added later.
- **Fixed 150 ms debounce** → Feels live without querying on every keystroke.
- **Markup highlighting after escaping** → Query words are simple tokens, so
  the replacement is safe.
- **Search state is not persisted** → Closing restores the previous view by
  state name, matching the reader's expectation.

## Migration Plan

No data migration. UI-only plus a lazy cache build.
