# Spec Delta

## MODIFIED Requirements

### Requirement: Discover notebook folder hierarchy
The application MUST discover pages only from non-hidden `.md` files whose YAML header carries the Cartapacio marker. A valid `X.md` page owns sibling folder `X/` as its bundle; valid `.md` files inside bundles become subpages. Intermediate directories containing descendant pages appear as pending pages, while asset-only folders are not pages. Hidden entries, symlinks, files outside bundles, and ignored folders with their subtrees are excluded.

#### Scenario: Folder and sibling file merge into one page
- **WHEN** the notebook contains a marker-valid `Projects.md` and a `Projects/` folder with a marker-valid `Projects/Plan.md`
- **THEN** the notebook contains one page `Projects` with content file `Projects.md` and subpage `Plan`, not separate folder and note entries

#### Scenario: Nested folders are discovered
- **WHEN** the notebook contains nested folders with marker-valid Markdown files
- **THEN** each marker-valid file is discovered with its nested page hierarchy and base path

#### Scenario: Directory without Markdown file is an implicit page
- **WHEN** the notebook contains `Journal/2026/12/2026-12-17.md` with a valid marker and none of the intermediate directories have sibling `.md` files
- **THEN** `Journal`, `2026`, and `12` appear as pending pages containing the valid page beneath them

#### Scenario: Other entries are ignored
- **WHEN** a notebook folder contains asset-only folders without pages, non-Markdown files outside any page bundle, hidden files, or hidden folders
- **THEN** none of those entries appear as notebook pages

#### Scenario: Ignored folder and its content are excluded from discovery
- **WHEN** `cartapacio.toml` lists `Archive` in `ignored_folders` and the notebook contains `Archive.md`, an `Archive/` folder, and nested pages inside it
- **THEN** the discovered notebook contains no `Archive` page or descendants while those files remain unchanged on disk

#### Scenario: Nested ignored folder is excluded
- **WHEN** `cartapacio.toml` lists `Projects/Drafts` in `ignored_folders` and `Projects` has other subpages
- **THEN** `Projects/Drafts` and its descendants are excluded from the discovered page tree while the other `Projects` content and subpages are discovered

### Requirement: Open initial notebook page
Whenever a notebook becomes active, the application MUST open its initial page: a valid configured `initial_page` first, otherwise a namesake page. Namesake resolution prefers the notebook folder name, then its slugified form, then any page or pending page whose name slugifies to the same value; if none exists, create one titled with the folder name in Edit view.

#### Scenario: Configured initial page takes precedence
- **WHEN** the notebook has a readable configured `initial_page` with a valid Cartapacio marker and also a namesake page
- **THEN** the application opens the configured page instead of the namesake page

#### Scenario: Existing namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page with a valid Cartapacio content file
- **THEN** the application opens that page in Read view and marks it active in the sidebar

#### Scenario: Slugged namesake page opens
- **WHEN** the user opens a notebook whose folder name matches a top-level page after slugification
- **THEN** the application opens that page instead of showing the page-selection placeholder

#### Scenario: Missing namesake page is created and opened in Edit
- **WHEN** the user opens a notebook that has other pages but no top-level page matching the notebook folder name
- **THEN** the application creates a new top-level page titled with the notebook folder name, including its leading level-one heading and marker header, and opens it in Edit view with the title field focused

#### Scenario: Matching implicit directory page opens as a draft
- **WHEN** the notebook contains a top-level directory with descendant pages matching the notebook folder name and no sibling `.md` content file
- **THEN** the application opens that pending page as an Edit draft without creating its `.md` file

#### Scenario: Matching malformed page is not overwritten
- **WHEN** a namesake `.md` path exists but does not contain a valid Cartapacio marker header
- **THEN** the application does not overwrite it or create a duplicate page and reports the failure

#### Scenario: Restored notebook opens its initial page
- **WHEN** the application restores the last notebook on startup
- **THEN** the initial namesake page opens using the same existing-or-create behavior

### Requirement: Folder-note page layout
A page MUST have a `.md` content file carrying the Cartapacio marker, and page identity MUST be keyed by its notebook-relative base path stem rather than by YAML title. A page `X` owns sibling folder `X/` as its bundle for assets and subpages; a pending page owns its directory as its bundle until its content file is created.

#### Scenario: Page content and subpages share a base path
- **WHEN** page `Projects` has content and assets or subpages
- **THEN** its content is stored in `Projects.md` and its assets and subpages are stored inside `Projects/`

#### Scenario: Nested page paths extend the parent path
- **WHEN** page `Plan` is a subpage of page `Projects` or its intermediate directory is pending
- **THEN** its content path is `Projects/Plan.md` and its own assets and subpages live under `Projects/Plan/`
