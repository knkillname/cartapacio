# page-document Specification

## Purpose

Represent a Cartapacio page as its slug, validated header, body, and preserved front matter so pages can be created, read, serialized, and saved without losing document content.

## Requirements

### Requirement: Page document model

A page SHALL expose its slug, its validated header, and the body text that follows the closing front-matter fence. It SHALL expose whether its schema version is supported. Page identity SHALL come from the slug, and an H1 in the body SHALL not be parsed as identity.

#### Scenario: Reading a supported page

- **WHEN** a document with a valid header and a Markdown body is read at `Projects/Notes.md`
- **THEN** the page has slug `Projects/Notes`, the parsed header, a body starting after the closing fence, and reports its schema as supported

#### Scenario: Treating the H1 as body content

- **WHEN** the body begins with `# Different Title` while the slug leaf is `Notes`
- **THEN** the page display identity remains `Notes` and the H1 is left unchanged in the body

#### Scenario: Retaining an unsupported page

- **WHEN** a valid page declares a newer `schema-version`
- **THEN** the page is represented and reports its schema as unsupported

### Requirement: Reading through page classification

Reading a document from a vault-relative Markdown path SHALL reuse the page predicate so that a file which is not Markdown, has an invalid slug, or has an invalid header is rejected with the predicate's typed reason instead of being represented as a page.

#### Scenario: Rejecting a missing header

- **WHEN** a valid-slug Markdown document has no front matter
- **THEN** reading it fails with the missing-header reason

#### Scenario: Rejecting an invalid slug

- **WHEN** `My Page.md` contains a valid header
- **THEN** reading it fails with the invalid-slug reason

#### Scenario: Rejecting a non-Markdown path

- **WHEN** `w/diagram.png` is read as a page
- **THEN** reading it fails with the not-markdown reason

### Requirement: Page creation template

Creating a page SHALL produce the Cartapacio content type, schema version 1, a quoted UTC ISO 8601 creation timestamp, a blank line, `# <display name>`, and a trailing blank line. Creation SHALL require a timezone-aware timestamp.

#### Scenario: Creating a top-level page

- **WHEN** a page named `Roadmap` is created at `2026-01-01T00:00:00Z`
- **THEN** the document is exactly the contract header followed by a blank line, `# Roadmap`, and a trailing blank line

#### Scenario: Creating a nested page

- **WHEN** a page is created at slug `Projects/Notes`
- **THEN** its H1 is `# Notes` and its slug carries the section path

#### Scenario: Rejecting a naive creation timestamp

- **WHEN** a page is created with a timestamp that has no timezone
- **THEN** creation fails with a validation error

### Requirement: Serialization preservation

Serializing a page SHALL concatenate the exact preserved header block with the untouched body so that reading and serializing an unchanged document reproduces it exactly, including comments, unknown keys, key order, quoting, and line endings.

#### Scenario: Preserving unknown keys and comments

- **WHEN** a page header contains a comment and an unknown key and the page is serialized without changes
- **THEN** the output still contains the same comment, key, and header text

#### Scenario: Preserving CRLF line endings

- **WHEN** a page document uses CRLF line endings and is serialized without changes
- **THEN** the output uses the same CRLF line endings

#### Scenario: Serializing a created page

- **WHEN** a newly created page is serialized
- **THEN** the output equals the creation template including its H1 and blank lines

### Requirement: Atomic document save

Saving a document SHALL write a temporary file in the destination directory, flush it, and replace the destination with an atomic rename. A failed save SHALL leave the previous destination unchanged and remove the temporary file.

#### Scenario: Replacing an existing document

- **WHEN** a document is saved over an existing file
- **THEN** the destination contains the new text and no temporary file remains

#### Scenario: Creating a new document

- **WHEN** a document is saved to a path that does not exist
- **THEN** the file is created with the given text

#### Scenario: Failing without damaging the destination

- **WHEN** the atomic replacement fails
- **THEN** the previous destination content is unchanged and the temporary file is removed

#### Scenario: Keeping the temporary file beside the destination

- **WHEN** a save creates its temporary file
- **THEN** the temporary file is in the same directory as the destination

### Requirement: Domain dependency boundary

The page document model and the atomic save helper SHALL not import `gi`, GTK, or Adwaita so documents can be created, serialized, and tested without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** the page document and atomic save modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`
