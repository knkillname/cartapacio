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
The application MUST accept an existing empty folder as a new notebook, create its default `cartapacio.toml` notebook configuration file, and MUST NOT create any other configuration or manifest files. On activation it MUST open the notebook's initial namesake page, creating a new top-level page titled with the notebook folder name and opening it in Edit view when that page does not exist.

#### Scenario: Empty folder becomes a notebook
- **WHEN** the user selects an empty folder as a new notebook
- **THEN** the notebook opens, its initial page behavior runs, and a default `cartapacio.toml` is created in the folder root

#### Scenario: No other configuration or manifest files are created
- **WHEN** the user selects an empty folder as a new notebook
- **THEN** the only non-page file created in the folder is `cartapacio.toml`, the only Markdown page file created is the initial page, and no other configuration or manifest file is added

#### Scenario: Existing notebook open leaves folder unchanged
- **WHEN** the user opens an existing notebook without `cartapacio.toml`
- **THEN** the notebook opens without creating a `cartapacio.toml` file

### Requirement: Open initial notebook page
Whenever a notebook becomes active, the application MUST open its initial page: a valid configured `initial_page` first, otherwise a namesake page. Namesake resolution prefers the notebook folder name, then its slugified form, then a page whose name slugifies to the same value; if none exists, create one titled with the folder name in Edit view.

#### Scenario: Configured initial page takes precedence
- **WHEN** the notebook has a readable configured `initial_page` and also a namesake page
- **THEN** the application opens the configured page instead of the namesake page

#### Scenario: Existing namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page with a Markdown content file
- **THEN** the application opens that page in Read view and marks it active in the sidebar

#### Scenario: Slugged namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page after slugification
- **THEN** the application opens that page instead of showing the page-selection placeholder

#### Scenario: Missing namesake page is created and opened in Edit
- **WHEN** the user opens a notebook that has other pages but no top-level page matching the notebook folder name
- **THEN** the application creates a new top-level page titled with the notebook folder name, including its leading level-one heading, and opens it in Edit view with the title field focused

#### Scenario: Matching implicit directory page opens as a draft
- **WHEN** the notebook contains a top-level directory matching the notebook folder name without a sibling `.md` content file
- **THEN** the application opens that implicit page as an Edit draft without creating its `.md` file

#### Scenario: Matching malformed page is not overwritten
- **WHEN** a matching namesake page exists but cannot be loaded because its front matter is malformed
- **THEN** the application shows the existing malformed-page error state and does not create or overwrite a duplicate page

#### Scenario: Restored notebook opens its initial page
- **WHEN** the application restores the last notebook on startup
- **THEN** the initial namesake page opens using the same existing-or-create behavior

### Requirement: Discover notebook folder hierarchy
The application MUST model non-hidden folders and non-hidden `.md` files as pages in one tree. A folder `X` and sibling file `X.md` under the same parent MUST merge into one page `X` whose subpages are the folder's contents; a folder without sibling `X.md` MUST still be discovered as an implicit page. Hidden entries, symlinks, other files, and folders listed in the notebook's `ignored_folders` setting with their sibling page/subtree MUST be ignored.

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

#### Scenario: Ignored folder and its content are excluded from discovery
- **WHEN** `cartapacio.toml` lists `Archive` in `ignored_folders` and the notebook contains `Archive.md`, an `Archive/` folder, and nested pages inside it
- **THEN** the discovered notebook contains no `Archive` page or descendants while those files remain unchanged on disk

#### Scenario: Nested ignored folder is excluded
- **WHEN** `cartapacio.toml` lists `Projects/Drafts` in `ignored_folders` and `Projects` has other subpages
- **THEN** `Projects/Drafts` and its descendants are excluded from the discovered page tree while the other `Projects` content and subpages are discovered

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
