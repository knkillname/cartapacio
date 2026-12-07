# vault-operations Specification

## Purpose

Perform page and section renames and moves as single operations that update descendants, links, and display names while refusing collisions and rolling back failures.

## Requirements

### Requirement: Rename a page and its namespace

Renaming a page SHALL move its Markdown file and any same-named namespace
directory, including child pages and assets. It SHALL update the first ATX H1 in
the renamed page to the new display name and SHALL preserve the page creation
timestamp.

#### Scenario: Renaming a page with a namespace

- **WHEN** `w.md` with `w/Child.md` and `w/pic.png` is renamed to `W`
- **THEN** `W.md`, `W/Child.md`, and `W/pic.png` exist and the old paths do not

#### Scenario: Updating the H1

- **WHEN** a page with `# w` is renamed to `W`
- **THEN** its body contains `# W` and its `created` value is unchanged

#### Scenario: Renaming a page without a namespace

- **WHEN** a page with no same-named directory is renamed
- **THEN** only its Markdown file moves

### Requirement: Move a page without renaming it

Moving a page SHALL relocate its Markdown file and namespace under another
parent. It SHALL NOT change the page H1.

#### Scenario: Moving a page under a section

- **WHEN** `Projects/Notes` with a namespace is moved under `Archive`
- **THEN** `Archive/Notes.md` and `Archive/Notes/Child.md` exist and the H1 is still `# Notes`

#### Scenario: Moving a page to the root

- **WHEN** a page is moved with no destination parent
- **THEN** the page lands at the vault root with its display name unchanged

### Requirement: Rename and move sections

Renaming or moving a section SHALL move its directory and every descendant page
and asset. It SHALL NOT change any page H1.

#### Scenario: Renaming a section

- **WHEN** `Projects` is renamed to `Archive`
- **THEN** `Archive/Roadmap.md` and `Archive/Design/Notes.md` exist and their H1s are unchanged

#### Scenario: Moving a section

- **WHEN** `Projects/Design` is moved under `Archive`
- **THEN** `Archive/Design/Notes.md` exists and `Projects/Design` no longer exists

### Requirement: Rewrite links affected by the operation

The operation SHALL rewrite links in every page that pointed to a moved page,
descendant, asset, or directory. It SHALL preserve link style, fragments,
queries, titles, and line endings through the existing rewriter.

#### Scenario: Rewriting inbound page links

- **WHEN** a page moves and another page links to it
- **THEN** the other page points at the new slug

#### Scenario: Rewriting links to descendants and assets

- **WHEN** a page or section with a child page and an asset moves
- **THEN** links to the child page and the asset use their new paths

#### Scenario: Rewriting links inside the moved page

- **WHEN** a moved page contains relative links
- **THEN** its links are recomputed from its new directory

### Requirement: Refuse collisions without changes

An operation SHALL refuse a destination that already has a page or directory.
A refused operation SHALL leave every file and link unchanged.

#### Scenario: Refusing a page collision

- **WHEN** a page is renamed to an existing page name
- **THEN** the operation fails and both pages remain

#### Scenario: Refusing a section collision

- **WHEN** a section is moved or renamed onto an existing directory
- **THEN** the operation fails and the original section remains

### Requirement: Roll back failed operations

If a move or link write fails, the operation SHALL restore moved files and
rewritten documents to their original state before raising the error.

#### Scenario: Rolling back a failed page move

- **WHEN** a link write fails after a page and namespace moved
- **THEN** the page and namespace return to their old paths and inbound links are restored

#### Scenario: Rolling back a failed section move

- **WHEN** a link write fails after a section moved
- **THEN** the section returns to its old path and links are restored

### Requirement: Report what an operation changed

Every operation SHALL return a summary with the number of pages moved, files
moved, links updated, and raw HTML links left unmanaged.

#### Scenario: Reporting a page rename

- **WHEN** a page with one child and one asset is renamed
- **THEN** the summary reports the moved pages, files, and rewritten links

#### Scenario: Reporting raw HTML

- **WHEN** an affected document contains a raw HTML link
- **THEN** the summary counts it as unmanaged and leaves it untouched

### Requirement: Reject missing sources and parents

An operation SHALL fail with a not-found error when the source page or section
does not exist or the destination parent is not a directory.

#### Scenario: Missing source page

- **WHEN** a page rename targets a slug with no page file
- **THEN** the operation fails with a not-found error

#### Scenario: Missing destination parent

- **WHEN** a move targets a section that does not exist
- **THEN** the operation fails with a not-found error
