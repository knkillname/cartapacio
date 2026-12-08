# table-of-contents Specification

## Purpose

Give an opted-in page a generated, accessible table of contents built from its
standard Markdown headings without changing the page body.

## Requirements

### Requirement: Opt-in front-matter switch

The page header SHALL read an optional `toc` boolean from existing YAML front
matter. Only `toc: true` SHALL enable the table of contents; an absent key or
`toc: false` SHALL leave the page unchanged. A non-boolean value SHALL be
ignored rather than blocking the page.

#### Scenario: Enabling the TOC

- **WHEN** a page header contains `toc: true`
- **THEN** the preview contains a generated table of contents

#### Scenario: Leaving the TOC off

- **WHEN** a page header has no `toc` key or contains `toc: false`
- **THEN** the preview contains no table of contents

#### Scenario: Ignoring an invalid value

- **WHEN** `toc` is a string or number
- **THEN** the page still opens and no TOC is shown

### Requirement: Generated navigation

The TOC SHALL be generated from the rendered heading levels and text, SHALL use
a navigation landmark, and SHALL link to the matching heading anchors. The TOC
SHALL NOT be inserted into the page body source or the editor text.

#### Scenario: Matching headings

- **WHEN** a page has headings at several levels and `toc: true`
- **THEN** the TOC lists each heading and each link points to its anchor

#### Scenario: Keeping the source clean

- **WHEN** the TOC is generated
- **THEN** the Markdown body and editor text still contain only the original
  headings

### Requirement: Stable unique anchors

Every heading in an enabled TOC SHALL receive a stable identifier derived from
its text. Duplicate heading text SHALL receive distinct identifiers.

#### Scenario: Duplicate headings

- **WHEN** two headings have the same text
- **THEN** they receive different anchors and the TOC links to each one

### Requirement: Accessible TOC

The TOC SHALL be keyboard reachable, SHALL have an accessible name, and SHALL
include a skip link to the main content.

#### Scenario: Using the keyboard

- **WHEN** a reader tabs through an enabled TOC
- **THEN** each link is focusable and the skip link reaches the main content
