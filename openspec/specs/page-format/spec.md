# page-format Specification

## Purpose

Define the Cartapacio front-matter contract and the rules that decide whether a vault file is a supported page, an unsupported newer page, or an ignored file.

## Requirements

### Requirement: Front-matter extraction

A document SHALL have a Cartapacio header only when its first line is exactly `---` and a later line closes the first front-matter block with `---`. The parser SHALL read only that first block and SHALL retain its exact source text.

#### Scenario: Extracting the header block

- **WHEN** a document begins with a complete `---` front-matter block followed by Markdown
- **THEN** the header is parsed and its raw text equals the original block

#### Scenario: Missing opening fence

- **WHEN** a document begins with `# Heading` instead of `---`
- **THEN** the file is ignored with a missing-header reason

#### Scenario: Missing closing fence

- **WHEN** a document opens a front-matter block but never closes it
- **THEN** the file is ignored with a malformed-header reason

#### Scenario: Ignoring later blocks

- **WHEN** the body contains another `---` line after the first header block
- **THEN** the parser still reads only the first block

### Requirement: Required header fields

A header SHALL include `content-type` equal to `text/vnd.cartapacio.page+markdown`, `schema-version` as an integer of at least 1, and `created` as a timezone-aware ISO 8601 timestamp. Missing required fields and invalid values SHALL be rejected.

#### Scenario: Accepting a complete header

- **WHEN** a header has the Cartapacio content type, schema version 1, and a `Z`-suffixed `created` timestamp
- **THEN** the file is recognized as a supported page

#### Scenario: Rejecting a wrong content type

- **WHEN** a header declares `content-type: text/markdown`
- **THEN** the file is ignored with a wrong-content-type reason

#### Scenario: Rejecting a missing schema version

- **WHEN** a header omits `schema-version`
- **THEN** the file is ignored with a missing-field reason

#### Scenario: Rejecting an invalid schema version

- **WHEN** `schema-version` is not an integer of at least 1
- **THEN** the file is ignored with an invalid-field reason

#### Scenario: Rejecting a created timestamp without a timezone

- **WHEN** `created` is a valid ISO 8601 timestamp but has no timezone
- **THEN** the file is ignored with an invalid-field reason

### Requirement: Safe bounded parsing

Header parsing SHALL use a safe YAML loader that cannot construct arbitrary Python objects and SHALL reject a front-matter block larger than 64 KiB. Malformed YAML SHALL be rejected without changing the document.

#### Scenario: Rejecting malformed YAML

- **WHEN** `schema-version` contains an unclosed flow sequence
- **THEN** the file is ignored with a malformed-header reason

#### Scenario: Rejecting unsafe YAML tags

- **WHEN** a header contains a Python object construction tag
- **THEN** the file is ignored with a malformed-header reason

#### Scenario: Rejecting an oversized header

- **WHEN** the front-matter block exceeds 64 KiB
- **THEN** the file is ignored with a header-too-large reason

### Requirement: Schema version support

Schema version 1 SHALL be supported. A header with a greater schema version SHALL be recognized as a page and marked unsupported so callers can open it read-only.

#### Scenario: Accepting the supported version

- **WHEN** a valid header declares `schema-version: 1`
- **THEN** the page is supported

#### Scenario: Recognizing a newer version

- **WHEN** a valid header declares `schema-version: 2`
- **THEN** the file is a page marked unsupported rather than an ignored file

### Requirement: Page classification

A page SHALL require a `.md` path, a valid page slug, and a valid header. A failed check SHALL produce an ignored result with one reason: not-markdown, invalid-slug, missing-header, malformed-header, header-too-large, wrong-content-type, missing-field, or invalid-field. Classification SHALL perform no filesystem access.

#### Scenario: Accepting a nested page

- **WHEN** `Projects/Design/Notes.md` has a valid header
- **THEN** it is classified as a supported page with slug `Projects/Design/Notes`

#### Scenario: Rejecting an invalid slug

- **WHEN** `My Page.md` has a valid header
- **THEN** it is ignored with an invalid-slug reason

#### Scenario: Rejecting a non-Markdown file

- **WHEN** `w/diagram.png` is classified
- **THEN** it is ignored with a not-markdown reason

### Requirement: Header preservation

A parsed header SHALL retain comments, key order, quoting, unknown keys, and the exact front-matter text so later writes can reproduce it. Unknown keys SHALL not cause rejection.

#### Scenario: Preserving unknown keys and comments

- **WHEN** a valid header contains `# note` and `custom-key: value`
- **THEN** the header is accepted and its raw text still contains both lines

### Requirement: Domain dependency boundary

The page-format domain modules SHALL NOT import `gi`, GTK, or Adwaita.

#### Scenario: Importing without GTK

- **WHEN** the page-format modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`

### Requirement: Optional metadata fields

A header MAY include `description`, `categories`, `tags`, `aliases`, `toc`, and
`redirect` in addition to the required fields. These fields SHALL be optional and
SHALL NOT change the required-field rules or the supported schema version. An
invalid optional value SHALL NOT reject the page.

#### Scenario: Parsing a header with optional fields

- **WHEN** a header contains required fields plus a valid description
- **THEN** the page is accepted and the description is available

#### Scenario: Keeping header rejection for required fields

- **WHEN** a header omits `created`
- **THEN** the page is still rejected as before, regardless of optional fields
