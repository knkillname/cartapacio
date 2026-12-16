# Spec Delta

## MODIFIED Requirements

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
