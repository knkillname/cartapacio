# special-pages Specification

## Purpose

Expose wiki-wide discovery views in one application surface without generating
files, while keeping ordering, counts, and empty states deterministic.

## Requirements

### Requirement: Special pages snapshot

The application SHALL build a Special pages snapshot from every supported page,
the link graph, and the category index. It SHALL expose All pages, Categories,
Wanted pages, Orphaned pages, and Random page. Counts SHALL match the underlying
collections.

#### Scenario: Listing every page

- **WHEN** a vault has supported pages
- **THEN** All pages lists every supported page exactly once in slug order

#### Scenario: Listing categories

- **WHEN** the vault has categories
- **THEN** the Categories view exposes the same groups, spellings, and page
  counts as the category index

#### Scenario: Listing wanted pages

- **WHEN** pages link to missing internal paths
- **THEN** Wanted pages lists each normalized path once with its sources

#### Scenario: Listing orphaned pages

- **WHEN** a supported page has no inbound links from another page
- **THEN** Orphaned pages lists it

#### Scenario: Matching counts

- **WHEN** the surface shows a count beside a view
- **THEN** the count equals the number of rows in that view

### Requirement: Random page selection

Random page SHALL choose only from supported pages. It SHALL never choose an
ignored or unsupported file. An empty vault SHALL report no random page instead
of raising.

#### Scenario: Choosing a random page

- **WHEN** the reader picks a random page
- **THEN** the selection is one of the supported pages

#### Scenario: Ignoring invalid files

- **WHEN** the vault contains an ignored Markdown file
- **THEN** Random page never selects that file

#### Scenario: Empty vault

- **WHEN** the vault has no supported pages
- **THEN** Random page reports that there is no page to choose

### Requirement: Special pages surface

The application SHALL provide one Special pages dialog with a view selector, a
refresh control, and a close control. Each view SHALL show either its rows or an
explicit empty state. The dialog SHALL expose accessible labels for its selector
and lists.

#### Scenario: Switching views

- **WHEN** the reader selects a view
- **THEN** the dialog shows that view's rows and count

#### Scenario: Empty view

- **WHEN** a view has no rows
- **THEN** the dialog shows a readable empty state instead of a blank list

#### Scenario: Loading state

- **WHEN** the reader refreshes the surface
- **THEN** a loading state is available while the snapshot is rebuilt

### Requirement: Stale index handling

The dialog SHALL mark itself stale when the link graph or category index changes
while it is open. Refreshing SHALL replace the snapshot and clear the stale
marker.

#### Scenario: Marking stale

- **WHEN** a page save changes the graph or categories while the dialog is open
- **THEN** the dialog shows a stale warning with a way to refresh

#### Scenario: Refreshing

- **WHEN** the reader refreshes a stale dialog
- **THEN** the lists and counts match the current indexes and the warning clears

### Requirement: Standard navigation and no vault files

Every page row SHALL open through the normal application navigation path.
Category rows SHALL open the category browser. Activating a Wanted pages row
SHALL create the missing page at that path and open it in Edit. Opening,
refreshing, or closing the Special pages surface SHALL NOT create or modify
files in the vault.

#### Scenario: Opening a page

- **WHEN** the reader activates a page in All pages or Orphaned pages
- **THEN** the page opens as if chosen in the sidebar

#### Scenario: Opening a category

- **WHEN** the reader activates a category row
- **THEN** the category browser opens on that category

#### Scenario: Creating a wanted page

- **WHEN** the reader activates a Wanted pages row
- **THEN** the missing page is created at that path and opened in Edit

#### Scenario: Keeping the vault clean

- **WHEN** the reader opens, refreshes, and closes Special pages without
  activating a wanted row
- **THEN** the vault contents are unchanged

### Requirement: Keyboard access

The application SHALL provide keyboard shortcuts to open Special pages and to
open a random page, and SHALL list them in the keyboard shortcuts dialog.

#### Scenario: Opening Special pages

- **WHEN** the reader presses the Special pages shortcut
- **THEN** the Special pages dialog opens

#### Scenario: Opening a random page

- **WHEN** the reader presses the Random page shortcut
- **THEN** a supported page opens through normal navigation
