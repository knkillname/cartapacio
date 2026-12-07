# search-ui Specification

## Purpose

Provide global, live search over the vault with clear results and a reversible
search state.

## Requirements

### Requirement: Search bar and shortcuts

The content area SHALL provide a search bar below the header. The search button
and `Ctrl+F` SHALL open it, and `Esc` SHALL close it.

#### Scenario: Opening from the keyboard

- **WHEN** `Ctrl+F` is pressed
- **THEN** the search bar is visible and its entry has focus

#### Scenario: Opening from the button

- **WHEN** the header search button is activated
- **THEN** the search action runs and the search bar opens

#### Scenario: Closing with Escape

- **WHEN** the search entry emits stop-search
- **THEN** search closes and the previous content returns

### Requirement: Debounced live search

Search SHALL query the global index after a short debounce as the entry text
changes. Empty text SHALL restore the previous content without querying.

#### Scenario: Finding a page body term

- **WHEN** the user types `Welcome`
- **THEN** the page whose body contains it appears in the results

#### Scenario: Debouncing a burst

- **WHEN** the entry changes several times quickly
- **THEN** only the latest query runs

#### Scenario: Empty query

- **WHEN** the entry is cleared
- **THEN** the previous content returns

### Requirement: Result presentation

Each result SHALL show its title, breadcrumb, and body snippet, with query words
emphasised. Results SHALL be ordered by the index's relevance and slug order.

#### Scenario: Showing a nested result

- **WHEN** a page under `Projects/Design` matches
- **THEN** its row shows the title, the `Projects / Design` breadcrumb, and a snippet

#### Scenario: Highlighting a match

- **WHEN** a result contains a query word
- **THEN** the word is emphasised in the title or snippet

### Requirement: No-results state

When a query has no matches, the content SHALL show an `Adw.StatusPage` titled
"No Results for “term”".

#### Scenario: Searching a missing term

- **WHEN** the user searches `zzzznotfound`
- **THEN** the no-results status page is visible with that term in the title

### Requirement: Open a result

Activating a result SHALL open its page, record it in navigation history, and
close search. Enter SHALL open the first result.

#### Scenario: Selecting a result

- **WHEN** a result row is activated
- **THEN** its page is shown and search is closed

#### Scenario: Pressing Enter

- **WHEN** Enter is pressed in the entry
- **THEN** the first result opens

### Requirement: Restore the previous content

Closing search or clearing the query SHALL restore the state shown before search
started, including section, page, or no-selection.

#### Scenario: Returning to a section

- **WHEN** search is opened from the `Projects` section and then closed
- **THEN** the section overview is visible again

### Requirement: Do not disturb the editor

Search SHALL not intercept ordinary typing. Opening search while editing SHALL
leave the editor buffer unchanged.

#### Scenario: Searching while editing

- **WHEN** the editor contains text and search is opened and queried
- **THEN** the editor text is unchanged

### Requirement: Lazy, external index

The search index SHALL be built on first use and SHALL live outside the Wiki
Folder. Loading pages without searching SHALL not create cache files inside the
vault.

#### Scenario: Building on first search

- **WHEN** search is opened for the first time
- **THEN** the index is rebuilt from the loaded pages

#### Scenario: Keeping the vault clean

- **WHEN** search runs
- **THEN** no cache file is written inside the Wiki Folder
