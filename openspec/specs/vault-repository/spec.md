# vault-repository Specification

## Purpose

Turn a Wiki Folder into a deterministic tree of sections, pages, and assets, and expose the primitive page repository operations that later reader, search, and editing changes build on.

## Requirements

### Requirement: Vault tree scanning

Scanning a Wiki Folder SHALL produce a tree rooted at a section containing child sections, page namespaces, pages, and assets. The scan SHALL skip entries whose names begin with a dot and SHALL not follow symbolic links. A path that is missing or is not a directory SHALL fail with a repository error.

#### Scenario: Scanning the basic fixture

- **WHEN** `tests/fixtures/vaults/basic` is scanned
- **THEN** the tree contains `Projects` and `Projects/Design` as sections, `w` as a page with a namespace, and `Home` as a page

#### Scenario: Skipping hidden entries

- **WHEN** a vault contains `.git/`, `.obsidian/`, or `.draft.md`
- **THEN** those entries are absent from the tree and absent from the ignored report

#### Scenario: Leaving symbolic links alone

- **WHEN** a vault contains a symbolic link to a file or directory
- **THEN** the scan does not follow the link and the link is not listed as a page or asset

#### Scenario: Rejecting a missing vault

- **WHEN** scanning targets a path that does not exist or is a regular file
- **THEN** the scan fails with a repository error

### Requirement: Page namespace detection

A directory SHALL be a page namespace when a sibling page file with the same stem exists, whether that page is supported or unsupported. A directory without such a sibling SHALL be a section. A sibling file that is ignored SHALL NOT create a page namespace.

#### Scenario: Pairing a page with its directory

- **WHEN** a vault contains `w.md` and a `w/` directory
- **THEN** `w` is a page and the contents of `w/` are its children and assets

#### Scenario: Treating an unpaired directory as a section

- **WHEN** a vault contains `Projects/` without `Projects.md`
- **THEN** `Projects` is a section

#### Scenario: Treating an empty directory as a section

- **WHEN** a vault contains an empty directory
- **THEN** the directory appears as a section with no children

#### Scenario: Ignoring a sibling that is not a page

- **WHEN** a vault contains `broken.md` with a missing header and a `broken/` directory
- **THEN** `broken` is a section and `broken.md` is listed in the ignored report

### Requirement: Asset classification

Every regular file that does not end in `.md` SHALL be an asset, not a page, and SHALL be attached to its containing section or page namespace. Assets SHALL never appear in the ignored report.

#### Scenario: Collecting an asset in a page namespace

- **WHEN** `w/diagram.png` is scanned
- **THEN** `diagram.png` is an asset of the `w` page and is not a page

#### Scenario: Collecting an asset in a section

- **WHEN** `Projects/photo.jpg` exists while `Projects` is a section
- **THEN** `photo.jpg` is an asset of the `Projects` section

### Requirement: Ignored file reporting

A `.md` file that fails page classification SHALL be absent from the tree and listed in the ignored report with its vault-relative path and typed reason. A file that cannot be decoded as UTF-8 SHALL be reported with a scanner-level reason instead of aborting the scan.

#### Scenario: Reporting an invalid slug

- **WHEN** a valid page is named `My Page.md`
- **THEN** it is ignored with the invalid-slug reason

#### Scenario: Reporting a missing header

- **WHEN** a `.md` file has no front matter
- **THEN** it is ignored with the missing-header reason

#### Scenario: Reporting a malformed header

- **WHEN** a `.md` file contains malformed YAML front matter
- **THEN** it is ignored with the malformed-header reason

#### Scenario: Reporting a non-UTF-8 document

- **WHEN** a `.md` file contains bytes that are not valid UTF-8
- **THEN** it is ignored with an invalid-encoding reason and the rest of the vault is still scanned

### Requirement: Unsupported page retention

A page whose schema version is newer than supported SHALL appear in the tree and be reported as unsupported, not ignored. Scanning SHALL continue normally around it.

#### Scenario: Retaining a newer page

- **WHEN** `newer.md` declares `schema-version: 2`
- **THEN** it appears as an unsupported page in the tree

### Requirement: Child ordering

Within each tree node, child sections SHALL be ordered before child pages. Within each group, names SHALL use locale-aware case-insensitive collation with a deterministic tie-break. Assets SHALL be ordered separately from sections and pages.

#### Scenario: Ordering sections before pages

- **WHEN** a node contains the section `Projects` and the page `Home`
- **THEN** `Projects` is listed before `Home`

#### Scenario: Ordering case variants deterministically

- **WHEN** a node contains both `Roadmap` and `roadmap`
- **THEN** both appear in a stable order that does not depend on filesystem enumeration order

#### Scenario: Ordering assets separately

- **WHEN** a page namespace contains pages and assets
- **THEN** assets are listed in their own ordered group after the child pages

### Requirement: Case-insensitive collision reporting

Scanning SHALL report pages in the same directory whose names differ only by case as a collision. Both pages SHALL remain in the tree, and the report SHALL name both slugs. A page and its same-named namespace SHALL NOT be reported as a collision.

#### Scenario: Reporting a case collision

- **WHEN** `Projects/Roadmap.md` and `Projects/roadmap.md` are scanned
- **THEN** the scan reports a collision naming both slugs and keeps both pages in the tree

#### Scenario: Not reporting a page and its namespace

- **WHEN** `w.md` and the `w/` directory both exist
- **THEN** no collision is reported for `w`

#### Scenario: Not reporting equal names in different directories

- **WHEN** `A/Notes.md` and `B/Notes.md` are scanned
- **THEN** no collision is reported

### Requirement: Reading a page

Reading a page by slug SHALL return its slug, validated header, and untouched body. An unsupported page SHALL be returned and marked unsupported. A missing file SHALL fail with a not-found error, and an unclassifiable document SHALL fail with a typed page error.

#### Scenario: Reading a supported page

- **WHEN** a valid page is read by its slug
- **THEN** the returned page has that slug and reports its schema as supported

#### Scenario: Reading an unsupported page

- **WHEN** a newer-schema page is read by its slug
- **THEN** the returned page reports its schema as unsupported

#### Scenario: Reading a missing page

- **WHEN** a slug with no Markdown file is read
- **THEN** the read fails with a not-found error

#### Scenario: Reading an unclassifiable document

- **WHEN** a file fails page classification
- **THEN** the read fails with the typed page error for its reason

### Requirement: Writing a page

Writing a page SHALL atomically replace or create its Markdown file from its slug and document. The write SHALL preserve the page document exactly and SHALL NOT create missing parent directories. A failed write SHALL leave the previous file unchanged.

#### Scenario: Writing a page round-trip

- **WHEN** a page with comments, unknown header keys, and CRLF line endings is written back
- **THEN** the file keeps the same header text and line endings

#### Scenario: Creating a page file

- **WHEN** a page is written into an existing section
- **THEN** the Markdown file is created with the page document

#### Scenario: Refusing a missing parent

- **WHEN** a page is written into a directory that does not exist
- **THEN** the write fails and no file is created

### Requirement: Moving a page file

Moving a page SHALL relocate only the page's Markdown file to the destination slug, leaving any namespace directory, assets, body, and links unchanged. It SHALL refuse to overwrite an existing destination and SHALL fail when the source does not exist.

#### Scenario: Moving a page file

- **WHEN** `Projects/Notes` is moved to `Archive/Notes`
- **THEN** `Archive/Notes.md` exists and `Projects/Notes.md` no longer exists

#### Scenario: Leaving the namespace in place

- **WHEN** a page with a same-named namespace is moved
- **THEN** the namespace directory and its assets stay at the original location

#### Scenario: Refusing to overwrite the destination

- **WHEN** the destination slug already has a Markdown file
- **THEN** the move fails and both files remain unchanged

#### Scenario: Moving a missing page

- **WHEN** the source slug has no Markdown file
- **THEN** the move fails with a not-found error

### Requirement: Deleting a page file

Deleting a page SHALL remove only the page's Markdown file and leave any same-named namespace, its child pages, and assets in place. Deleting a missing page SHALL fail with a not-found error.

#### Scenario: Deleting a page file

- **WHEN** a page is deleted
- **THEN** its Markdown file is removed

#### Scenario: Leaving the namespace in place

- **WHEN** a page with a same-named namespace is deleted
- **THEN** the namespace directory, child pages, and assets remain

#### Scenario: Deleting a missing page

- **WHEN** the slug has no Markdown file
- **THEN** the delete fails with a not-found error

### Requirement: Document newline preservation

Reading a page from disk SHALL preserve its original line endings. Serializing a page read from disk SHALL reproduce its header and body bytes exactly.

#### Scenario: Preserving CRLF through the repository

- **WHEN** a CRLF page is read and written back by the repository
- **THEN** the file still uses CRLF line endings

### Requirement: Debug scan command

`python -m cartapacio.debug scan --vault PATH` SHALL print a deterministic tree of sections, pages, and assets, followed by the ignored report with reasons. It SHALL exit non-zero when the vault path is missing or is not a directory.

#### Scenario: Printing the fixture tree

- **WHEN** the command scans the basic fixture
- **THEN** the output shows `Projects` as a section, `w` with its child and asset, and `newer` as unsupported

#### Scenario: Printing the ignored report

- **WHEN** the command scans the basic fixture
- **THEN** the output lists each ignored file with its reason

#### Scenario: Rejecting an invalid vault

- **WHEN** the command targets a path that is not a directory
- **THEN** it exits non-zero and prints an error

### Requirement: GTK-free boundary

The repository port and vault tree model SHALL not import GTK or Adwaita. The filesystem adapter and debug command SHALL run without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** the repository and tree modules are imported in a process without GTK
- **THEN** they import successfully and do not load `gi`

### Requirement: Namespace move primitive

The repository SHALL move a page Markdown file and its same-named namespace
directory in one operation. It SHALL fail when neither exists, SHALL refuse an
existing destination, and SHALL restore an already moved directory when the
page-file move fails.

#### Scenario: Moving a page and namespace

- **WHEN** a namespace move targets a page with a same-named directory
- **THEN** both the file and directory appear at the destination

#### Scenario: Moving only one part

- **WHEN** the source has only a page file or only a namespace directory
- **THEN** the existing part moves and the missing part is ignored

#### Scenario: Rejecting a missing source

- **WHEN** neither the page file nor the namespace directory exists
- **THEN** the move fails with a not-found error

#### Scenario: Refusing a destination collision

- **WHEN** the destination page file or directory exists
- **THEN** the move fails without changing either source

#### Scenario: Restoring a directory after a partial failure

- **WHEN** the directory moves but the page-file move fails
- **THEN** the directory returns to its original path

### Requirement: Section move primitive

The repository SHALL move a section directory to a destination path. It SHALL
fail when the source directory is missing or the destination exists.

#### Scenario: Moving a section directory

- **WHEN** an existing section directory is moved
- **THEN** the directory appears at the destination

#### Scenario: Rejecting a missing section

- **WHEN** the source directory does not exist
- **THEN** the move fails with a not-found error

#### Scenario: Refusing a section collision

- **WHEN** the destination directory already exists
- **THEN** the move fails without changing the source

### Requirement: Create page primitive

The repository SHALL create a page file with the contract document and SHALL
create missing parent namespace directories. It SHALL NOT create a same-named
namespace directory for a top-level page.

#### Scenario: Creating a page in a new namespace

- **WHEN** a page is created below a missing namespace directory
- **THEN** the directory is created and the page file is written atomically

#### Scenario: Creating a top-level page

- **WHEN** a page is created at the root
- **THEN** only its Markdown file is written
