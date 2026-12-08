# page-metadata Specification

## Purpose

Let existing front matter carry validated optional metadata without changing the
required page contract, and show a read-only summary of the page.

## Requirements

### Requirement: Optional metadata registry

The page header SHALL read `description`, `categories`, `tags`, `aliases`, `toc`,
and `redirect` from the existing front matter. Each field SHALL be optional and
SHALL default to absent. The header SHALL accept the document when optional
metadata is missing or invalid.

#### Scenario: Reading valid metadata

- **WHEN** a header contains a description, categories, tags, aliases, and a
  redirect
- **THEN** the parsed metadata exposes each value

#### Scenario: Keeping a page without metadata

- **WHEN** a header contains only the required fields
- **THEN** the page opens exactly as before and every optional value is absent

### Requirement: Metadata validation

A metadata value SHALL be validated against its registered kind. A string field
SHALL be a non-empty string. A list field SHALL accept a single string or a list
of non-empty strings. `toc` SHALL be a boolean. An invalid value SHALL be
ignored and reported as a non-fatal diagnostic that names the field.

#### Scenario: Rejecting a non-string description

- **WHEN** `description` is a number
- **THEN** the description is absent and a diagnostic names `description`

#### Scenario: Rejecting a mixed list

- **WHEN** `tags` contains a non-string entry
- **THEN** the invalid entry is ignored and a diagnostic names `tags`

#### Scenario: Accepting a scalar list field

- **WHEN** `categories` is a single string
- **THEN** the header treats it as a one-item category list

### Requirement: Unknown keys and source preservation

Unknown front-matter keys SHALL be ignored without a diagnostic and SHALL remain
in the exact raw header. Reading metadata SHALL NOT rewrite the document.

#### Scenario: Preserving an unknown key

- **WHEN** a header contains `custom: value`
- **THEN** metadata parsing succeeds and `raw` still contains the original key

### Requirement: Search integration

Page metadata text SHALL be part of the page search document so a query can match
a description, category, tag, or alias even when the body does not contain it.

#### Scenario: Searching metadata

- **WHEN** a page description contains `quantum` and the body does not
- **THEN** a search for `quantum` returns that page

### Requirement: Page Information surface

The application SHALL provide a read-only **Page Information** dialog for the
current page. It SHALL show the title, created time, modified time, word count,
heading count and labels, description, categories, tags, aliases, redirect, and
inbound and outbound link counts. It SHALL show metadata diagnostics when any
exist. It SHALL NOT provide a form for editing metadata.

#### Scenario: Opening Page Information

- **WHEN** the Page Information action runs on a page with metadata
- **THEN** the dialog shows the metadata values and link counts

#### Scenario: Showing diagnostics

- **WHEN** a page has an invalid metadata value
- **THEN** the dialog shows a warning naming the field

#### Scenario: Keeping metadata read-only

- **WHEN** the reader opens Page Information
- **THEN** the dialog has no editable fields and the header source is unchanged
