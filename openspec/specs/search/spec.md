# search Specification

## Purpose

Provide fast, disposable full-text search over Cartapacio page titles and bodies while keeping Markdown as the only source of truth.

## Requirements

### Requirement: Index page content

The index SHALL store each page's slug, display title, and body without front
matter. Indexing a page that already exists SHALL replace its previous entry.

#### Scenario: Indexing a page

- **WHEN** a page named `Roadmap` is indexed
- **THEN** a query for `Roadmap` returns its slug and title

#### Scenario: Searching the body

- **WHEN** a page body contains `design notes`
- **THEN** a query for `design` finds that page

#### Scenario: Excluding front matter

- **WHEN** a page header contains `schema-version`
- **THEN** a query for `schema` does not match that page

#### Scenario: Replacing an entry

- **WHEN** a page is indexed twice
- **THEN** only one result is returned for it

### Requirement: Remove and rebuild

Removing a page SHALL delete its index entry. Rebuilding SHALL discard existing
entries and index the supplied pages in one pass. A missing or corrupt index
SHALL be rebuildable without touching the vault.

#### Scenario: Removing a page

- **WHEN** a page is removed from the index
- **THEN** queries no longer return it

#### Scenario: Rebuilding the index

- **WHEN** the index is rebuilt from a scanned vault
- **THEN** every page is queryable and stale entries are gone

#### Scenario: Rebuilding a missing index

- **WHEN** the cache file does not exist
- **THEN** rebuilding creates it and search works

### Requirement: Query results

A query SHALL return page slug, title, a body snippet, and a rank. Results
SHALL be ordered by relevance and then by slug for deterministic ties.

#### Scenario: Returning snippets

- **WHEN** a body matches a query
- **THEN** the result includes a snippet from the body

#### Scenario: Ordering results

- **WHEN** several pages match
- **THEN** results are ordered by rank and then slug

#### Scenario: Rejecting an empty query

- **WHEN** the query has no searchable terms
- **THEN** the search returns no results instead of failing

### Requirement: Cache location is keyed by vault

The index SHALL live in the XDG cache directory and SHALL use a path derived
from the resolved Wiki Folder path. It SHALL never be written inside the vault.

#### Scenario: Using a per-vault cache file

- **WHEN** two different Wiki Folders are indexed
- **THEN** they use different cache files

#### Scenario: Keeping the vault read-only

- **WHEN** the index is created or rebuilt
- **THEN** no file is added or changed inside the Wiki Folder

### Requirement: Search debug command

`python -m cartapacio.debug search --vault PATH --query TEXT` SHALL rebuild the
index from the vault, run the query, and print each result's slug, title, and
snippet deterministically.

#### Scenario: Printing search results

- **WHEN** the command searches the basic fixture for `roadmap`
- **THEN** it prints the matching page slugs and titles

#### Scenario: Printing no results

- **WHEN** the query matches nothing
- **THEN** the command exits successfully without result lines

### Requirement: GTK-free boundary

The search port and SQLite adapter SHALL not import GTK or Adwaita and SHALL run
without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** the search modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`
