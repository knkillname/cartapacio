# link-graph Specification

## Purpose

Give readers a vault-wide view of inbound links, missing targets, and pages that
nothing points to, without adding new Markdown syntax or a separate scan.

## Requirements

### Requirement: Backlinks with context

The application SHALL build a link graph from the existing Markdown links of
every page. A backlink SHALL record the source page, the link text, and a short
line of source context. Self-links SHALL NOT appear as backlinks.

#### Scenario: Listing what links here

- **WHEN** a page is linked from another page
- **THEN** its backlinks list the source page, the link text, and the source line

#### Scenario: Ignoring a self-link

- **WHEN** a page links only to itself
- **THEN** it has no backlinks from that link

#### Scenario: Ignoring images and external links

- **WHEN** a page embeds an image or links to an external site
- **THEN** the graph does not treat either as a backlink

### Requirement: Wanted pages

Broken links whose missing target is inside the Wiki Folder SHALL be grouped by
normalized vault path. Each wanted entry SHALL name the missing path and the
pages that want it. Ignored files SHALL NOT participate.

#### Scenario: Listing a missing target

- **WHEN** two pages link to a missing `Missing.md`
- **THEN** the wanted list contains one entry for that path with both sources

### Requirement: Orphaned pages

A page SHALL be orphaned when no other page links to it. Ignored files SHALL NOT
appear, and a self-link SHALL NOT stop a page from being orphaned.

#### Scenario: Reporting an unlinked page

- **WHEN** a page has no inbound links from other pages
- **THEN** it appears in the orphaned list

### Requirement: The What Links Here surface

The page actions SHALL include a **What Links Here** dialog listing backlinks.
Selecting a backlink SHALL open its source page. An empty state SHALL explain
that no page links here.

#### Scenario: Opening the dialog

- **WHEN** the What Links Here action runs for a page with backlinks
- **THEN** a dialog lists each source page, link text, and context

#### Scenario: Opening a source page

- **WHEN** the reader selects a backlink
- **THEN** the application opens that source page

### Requirement: Graph refresh

The graph SHALL update incrementally when the current page is saved. It SHALL be
rebuilt after rename, move, delete, and external filesystem changes so no stale
entries remain.

#### Scenario: Saving a page

- **WHEN** an autosave changes a page's links
- **THEN** that page's backlinks and wanted entries are replaced

#### Scenario: Renaming a page

- **WHEN** a page is renamed
- **THEN** backlinks point at the new page and none keep the old target

### Requirement: Deterministic debug output

The developer command line SHALL expose a `graph` subcommand that prints
backlinks, wanted pages, and orphaned pages in a stable order.

#### Scenario: Printing the graph

- **WHEN** `cartapacio.debug graph` runs on a vault
- **THEN** the output lists the same sections and order on every run

### Requirement: Graph performance

Building the graph for a 5,000-page Wiki Folder SHALL stay within the documented
scan budget.

#### Scenario: Building a large graph

- **WHEN** a 5,000-page vault is scanned
- **THEN** graph construction completes within the scan budget
