# notebook-workspace Specification

## Purpose
Opens and validates a local folder as a notebook and discovers its non-hidden folder hierarchy and Markdown notes for the application.

## Requirements

### Requirement: Open an existing notebook folder
The application MUST let the user choose an existing local folder and load it as the active notebook.

#### Scenario: Existing folder opens
- **WHEN** the user selects an existing readable folder as a notebook
- **THEN** the application loads its pages and subpages as the active notebook

#### Scenario: Unreadable folder is rejected
- **WHEN** the user selects a folder that cannot be read
- **THEN** the application shows an error and leaves the previous notebook state unchanged

### Requirement: Start a notebook in an empty folder
The application MUST accept an existing empty folder as a new notebook without creating extra configuration or manifest files.

#### Scenario: Empty folder becomes a notebook
- **WHEN** the user selects an empty folder as a notebook
- **THEN** the notebook opens with an empty page index and the empty-notebook state is available

### Requirement: Discover notebook folder hierarchy
The application MUST model non-hidden folders and non-hidden `.md` files as pages in one tree. A folder `X` and sibling file `X.md` under the same parent MUST merge into one page `X` whose subpages are the folder's contents; a folder without sibling `X.md` MUST still be discovered as an implicit page. Hidden entries, symlinks, and other files MUST be ignored.

#### Scenario: Folder and sibling file merge into one page
- **WHEN** the notebook contains `Projects.md` and a `Projects/` folder with `Projects/Plan.md`
- **THEN** the notebook contains one page `Projects` with content file `Projects.md` and subpage `Plan`, not separate folder and note entries

#### Scenario: Nested folders are discovered
- **WHEN** the notebook contains nested folders with Markdown files
- **THEN** each folder-backed page is discovered with its nested subpages in the page hierarchy

#### Scenario: Directory without Markdown file is an implicit page
- **WHEN** the notebook contains a non-hidden `Archive/` folder with no sibling `Archive.md` file
- **THEN** the notebook contains an implicit page `Archive` with no content file

#### Scenario: Other entries are ignored
- **WHEN** a notebook folder contains non-Markdown files, hidden files, or hidden folders
- **THEN** those entries do not appear as notebook pages

### Requirement: Deterministic notebook ordering
Notebook pages MUST be ordered deterministically at every level of the page tree, sorted alphabetically case-insensitively with a stable tiebreak.

#### Scenario: Sidebar data has stable order
- **WHEN** a notebook has sibling pages with different letter casing
- **THEN** pages at each level are returned in a stable case-insensitive alphabetical order

### Requirement: Folder-note page layout
A page MUST store its Markdown content in a sibling `.md` file beside the same-named folder that holds its subpages, relative to its parent page or the notebook root. Page identity MUST be keyed by that shared path stem rather than by YAML title.

#### Scenario: Page content and subpages share a base path
- **WHEN** page `Projects` has content and subpages
- **THEN** its content is stored in `Projects.md` and its subpages are stored inside `Projects/`

#### Scenario: Nested page paths extend the parent path
- **WHEN** page `Plan` is a subpage of page `Projects`
- **THEN** its content path is `Projects/Plan.md` and its own subpages live under `Projects/Plan/`
