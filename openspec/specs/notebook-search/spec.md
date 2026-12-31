# notebook-search Specification

## Purpose
Lets users filter pages across the active notebook by title or body content through GNOME's standard search-bar pattern, with live tolerant results and accessible content-view navigation.

## Requirements

### Requirement: HIG search-bar entry point
While a notebook is open, the content header MUST expose a toggling `Search Pages` button with accessible name and tooltip, hidden in Edit view while `Ctrl+F` remains available, and `Ctrl+F` MUST open and focus a HIG Vue search bar beneath the header. `Esc` or toggling MUST close search and restore the prior view; entering from Edit flushes pending edits first and failed saves keep Edit open.

#### Scenario: Header button opens the search bar
- **WHEN** a notebook is open and the user activates the header search button
- **THEN** the search bar appears beneath the header bar with its entry focused and the button shows its active pressed state

#### Scenario: Ctrl+F opens and focuses search
- **WHEN** a notebook is open and the user presses `Ctrl+F` in Read, Edit, Resources, or Tasks view
- **THEN** the search bar appears beneath the header bar and the search entry receives focus

#### Scenario: Closing search restores the previous view
- **WHEN** the user presses `Esc`, clears and closes search, or toggles the header search button off
- **THEN** the search bar closes and the view, page, and selection active before search are restored without modifying the page

#### Scenario: Entering search flushes pending edits safely
- **WHEN** the user opens search while Edit view has pending changes and saving succeeds
- **THEN** the changes are saved before search results replace the content view

#### Scenario: Failed save keeps Edit open
- **WHEN** the user opens search while Edit view has pending changes and saving fails
- **THEN** the application keeps Edit view open with the save-failure banner and does not open search

#### Scenario: Search is unavailable without a notebook
- **WHEN** no notebook is open
- **THEN** the search button and `Ctrl+F` action are insensitive or hidden and no search view opens

### Requirement: Live tolerant matching and ranking
Search MUST update live as the query changes and match page display titles and marker-valid bodies with case-insensitive substring and multi-token matching tolerant of common accents and minor typos through bounded approximate matching; results MUST rank title exact/prefix/substring matches before body and approximate matches, use a deterministic title/path tiebreak, and provide a short snippet around the first body match.

#### Scenario: Title and body matches are found
- **WHEN** the user searches for a term present in one page title and another page body
- **THEN** both pages appear, the title match is ordered before the body-only match, and the body result shows a snippet containing the matched text

#### Scenario: Case, accents, and minor typos are tolerated
- **WHEN** the query differs from page text by letter case, common accents or diacritics, or one minor typo
- **THEN** the matching page is still found and ranked as a tolerant match without corrupting the snippet

#### Scenario: Multi-token queries match across order
- **WHEN** the user types multiple words that appear in a page in a different order
- **THEN** the page matches when all tokens are present and is ranked with other results using the same relevance rules

#### Scenario: Pending pages match by visible title
- **WHEN** a pending directory page has a visible title matching the query but no content file
- **THEN** the pending page appears in results and can be opened as an Edit draft

#### Scenario: Result ordering is deterministic
- **WHEN** multiple pages match the same query
- **THEN** results are ordered by relevance category and then a stable title/path tiebreak so repeated searches return the same order

### Requirement: Global active-notebook scope and safety
Search MUST cover all pages in the active notebook regardless of the current view, sidebar branch, journal calendar, or open page; MUST include pending pages by title; MUST exclude ignored folders, hidden entries, symlinks, assets, unmanaged files, non-Cartapacio Markdown, and other notebooks; and MUST NOT create or modify any file.

#### Scenario: Search works from every view and covers all pages
- **WHEN** the user opens search while in Read, Edit, Resources, Tasks, or a collapsed sidebar branch
- **THEN** matches come from every page in the active notebook rather than only the current page or visible tree branch

#### Scenario: Ignored folders are excluded from search
- **WHEN** a term matches pages inside a folder listed in `ignored_folders`
- **THEN** those pages do not appear in search results even though their files remain on disk

#### Scenario: Non-page and unsafe entries are excluded
- **WHEN** a term matches a plain Markdown file without the Cartapacio marker, an asset, a hidden file, or a symlinked entry
- **THEN** that entry does not appear in search results and its bytes are not read as a page

#### Scenario: Searching never writes to the notebook
- **WHEN** the user types queries, clears search, or opens results
- **THEN** no file or directory is created or changed inside the notebook and no search index file is stored there

### Requirement: Incremental content-view results and placeholders
Search results MUST appear in the main content view, not in the sidebar, and MUST update live and incrementally as matches are collected instead of waiting for the complete scan; each result MUST show its display title, notebook-relative path, and snippet when a body match exists, and empty or no-result searches MUST show a symbolic placeholder page in the content view with a heading and guidance.

#### Scenario: Results stream in before the scan finishes
- **WHEN** a query matches pages collected early in a large notebook while later pages are still being scanned
- **THEN** the early matches are visible in the content view before the complete scan finishes and are updated as additional batches arrive

#### Scenario: No results use a symbolic placeholder
- **WHEN** the user searches for text that matches no page
- **THEN** the content view shows a symbolic placeholder page with a `No Results` heading and guidance instead of an empty list or previous page content

#### Scenario: Results are accessible and listed deterministically
- **WHEN** results are shown and the user navigates with a screen reader or keyboard
- **THEN** each result exposes an accessible label with title, path, and snippet, and the list preserves relevance and stable tie ordering

### Requirement: Result activation and view restoration
Activating a result MUST open it through the normal page-navigation path, record history, select the page in the sidebar, and close search to show the page view: existing marker-valid pages open in Read view and pending pages open as Edit drafts without creating files; results MUST be operable by pointer, keyboard arrows, and `Return`.

#### Scenario: Activating an existing page result
- **WHEN** the user activates a result for an existing marker-valid page
- **THEN** search closes, the page opens in Read view, is selected in the sidebar tree, and navigation history records the move

#### Scenario: Activating a pending page result
- **WHEN** the user activates a result for a pending directory page
- **THEN** search closes and the page opens in Edit view as a draft without creating its `.md` file

#### Scenario: Keyboard activation opens the selected result
- **WHEN** focus is in the result list and the user moves with arrow keys and presses `Return`
- **THEN** the selected result opens through the same navigation path as a pointer activation

### Requirement: Search refresh and responsive cancellation
Search queries MUST be coalesced and run off the renderer/main UI path with requestId correlation and cancellation; results from a superseded query, closed search, notebook switch, ignored-folder change, or workspace generation MUST be discarded, and notebook edits, renames, moves, and deletions MUST be reflected on the next query or refresh.

#### Scenario: Stale results do not replace a newer query
- **WHEN** the user types a new query before an earlier query finishes
- **THEN** the earlier batch and any later completion are discarded and only the latest query is shown

#### Scenario: Search reflects notebook changes
- **WHEN** a page is edited, renamed, moved, deleted, or made ignored and the user searches again or the active query refreshes
- **THEN** results reflect the current notebook state without stale titles, paths, or matches

#### Scenario: Closing search cancels work
- **WHEN** the user closes search while a query is running
- **THEN** the running job is cancelled and no late result reopens or changes the content view

### Requirement: Indexed tolerant search postings
Search MUST use a disposable per-workspace inverted index built from cached normalized page titles/bodies so queries do not reread and normalize every note body. Indexed search MUST preserve exact ranking tiers, prefix/substring behavior, bounded typo tolerance, snippets, exclusions, pending-page matches, cancellation, and incremental result batches; changed/renamed/deleted pages MUST update or invalidate postings.

#### Scenario: Query uses postings instead of disk bodies
- **WHEN** a user searches an open notebook with a warm valid search index
- **THEN** matching examines indexed postings/normalized metadata rather than reading every note body from disk and returns the same ranked results and snippets

#### Scenario: Exact and prefix matches are accelerated
- **WHEN** the query contains exact or prefix tokens present in many pages
- **THEN** results come from posting lists/token lookups without full-body scans and keep deterministic rank ordering

#### Scenario: Typo tolerance uses candidate vocabulary
- **WHEN** a query token has a one- or two-character typo
- **THEN** approximate matching is evaluated only over bounded candidate vocabulary/postings within the existing tolerance rules rather than every character of every body

#### Scenario: Index invalidation follows mutations and external changes
- **WHEN** a page is saved, renamed, moved, deleted, or changed externally
- **THEN** its postings are updated or invalidated before the next query and stale results are discarded safely

#### Scenario: Index stays outside notebooks and cancellable
- **WHEN** search builds, updates, or persists the index or the user types a superseding query
- **THEN** no cache/index file is written inside a notebook and superseded generation work is cancelled
