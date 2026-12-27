# Spec Delta

## MODIFIED Requirements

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
