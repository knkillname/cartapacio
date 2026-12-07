# Spec Delta

## ADDED Requirements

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
