# notebook-workspace Specification

## Purpose
Opens and validates a local folder or `.zip` notebook workspace and discovers its non-hidden folder hierarchy and Markdown notes for the application.

## Requirements

### Requirement: Open an existing notebook folder
The application MUST let the user choose an existing local folder or `.zip` notebook file through the platform dialog adapter and load it as the active notebook through the Electron host, keeping platform storage/path handling behind core ports.

#### Scenario: Existing folder opens
- **WHEN** the user selects an existing readable folder as a notebook
- **THEN** the application loads its pages and subpages as the active notebook

#### Scenario: Existing ZIP notebook opens
- **WHEN** the user selects an existing readable `.zip` notebook file as a notebook
- **THEN** the application loads its pages and subpages as the active notebook through the archive workspace path

#### Scenario: Unreadable folder is rejected
- **WHEN** the user selects a folder or `.zip` notebook that cannot be read
- **THEN** the application shows an error and leaves the previous notebook state unchanged

#### Scenario: Invalid ZIP notebook is rejected
- **WHEN** the user selects a malformed, encrypted, encrypted-entry, or unsupported `.zip` file as a notebook
- **THEN** the application shows a concise error, leaves the selected archive unchanged, and keeps the previous notebook or placeholder state usable

### Requirement: Start a notebook in an empty folder
The application MUST accept an existing empty folder or a new `.zip` notebook path as a new notebook, create its default `cartapacio.toml` notebook configuration file inside the notebook workspace, and MUST NOT create any other configuration or manifest files. On activation it MUST open the notebook's initial namesake page, creating a new top-level page titled with the notebook name and opening it in Edit view when that page does not exist.

#### Scenario: Empty folder becomes a notebook
- **WHEN** the user selects an empty folder as a new notebook
- **THEN** the notebook opens, its initial page behavior runs, and a default `cartapacio.toml` is created in the folder root

#### Scenario: New ZIP notebook becomes a notebook
- **WHEN** the user chooses a new `.zip` path through the save-file flow as a new notebook
- **THEN** the archive is created with a default `cartapacio.toml` at its root, the initial page behavior runs, and the archive opens as the active notebook

#### Scenario: No other configuration or manifest files are created
- **WHEN** the user selects an empty folder or new `.zip` path as a new notebook
- **THEN** the only non-page file created in the notebook workspace is `cartapacio.toml`, the only Markdown page file created is the initial page, and no other configuration or manifest file is added

#### Scenario: Existing notebook open leaves folder unchanged
- **WHEN** the user opens an existing folder notebook without `cartapacio.toml`
- **THEN** the notebook opens without creating a `cartapacio.toml` file

#### Scenario: Existing ZIP notebook open leaves archive unchanged
- **WHEN** the user opens an existing `.zip` notebook without `cartapacio.toml`
- **THEN** the notebook opens without creating a `cartapacio.toml` entry or otherwise rewriting the archive merely to open it

### Requirement: Open initial notebook page
Whenever a notebook becomes active, the application MUST first restore a valid remembered last page when one exists and is not hidden, ignored, or missing; otherwise it MUST open its initial page: a valid configured `initial_page` first, otherwise a namesake page. Namesake resolution prefers the notebook folder name, then its slugified form, then any page or pending page whose name slugifies to the same value; if none exists, create one titled with the folder name in Edit view.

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

### Requirement: Discover notebook folder hierarchy
The application MUST discover pages only from non-hidden `.md` files whose YAML header carries the Cartapacio marker in folder and archive workspaces. A valid `X.md` page owns sibling folder `X/` as its bundle; valid `.md` files inside bundles become subpages. Intermediate directories containing descendant pages appear as pending pages, while asset-only folders are not pages. Hidden entries, symlinks, files outside bundles, and ignored folders with their subtrees are excluded.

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
- **WHEN** a notebook folder or archive contains asset-only folders without pages, non-Markdown files outside any page bundle, hidden files, or hidden folders
- **THEN** none of those entries appear as notebook pages

#### Scenario: Ignored folder and its content are excluded from discovery
- **WHEN** `cartapacio.toml` lists `Archive` in `ignored_folders` and the notebook contains `Archive.md`, an `Archive/` folder, and nested pages inside it
- **THEN** the discovered notebook contains no `Archive` page or descendants while those files remain unchanged in the folder or archive

#### Scenario: Nested ignored folder is excluded
- **WHEN** `cartapacio.toml` lists `Projects/Drafts` in `ignored_folders` and `Projects` has other subpages
- **THEN** `Projects/Drafts` and its descendants are excluded from the page tree while the other `Projects` content and subpages are discovered

#### Scenario: Archive entries follow the same hierarchy rules
- **WHEN** a `.zip` notebook contains `Projects.md`, `Projects/Plan.md`, assets, hidden entries, and ignored-folder entries
- **THEN** discovery produces the same page tree and exclusions as the equivalent folder notebook, and hidden reserved entries are never pages

### Requirement: Deterministic notebook ordering
Notebook pages MUST be ordered deterministically at every level of the page tree, sorted alphabetically case-insensitively with a stable tiebreak.

#### Scenario: Sidebar data has stable order
- **WHEN** a notebook has sibling pages with different letter casing
- **THEN** pages at each level are returned in a stable case-insensitive alphabetical order

### Requirement: Folder-note page layout
A page MUST have a `.md` content file carrying the Cartapacio marker, and page identity MUST be keyed by its notebook-relative base path stem rather than by YAML title. A page `X` owns sibling folder `X/` as its bundle for assets and subpages; a pending page owns its directory as its bundle until its content file is created. Archive workspaces use the same notebook-relative paths as ZIP entries.

#### Scenario: Page content and subpages share a base path
- **WHEN** page `Projects` has content and assets or subpages
- **THEN** its content is stored in `Projects.md` and its assets and subpages are stored inside `Projects/`

#### Scenario: Nested page paths extend the parent path
- **WHEN** page `Plan` is a subpage of page `Projects` or its intermediate directory is pending
- **THEN** its content path is `Projects/Plan.md` and its own assets and subpages live under `Projects/Plan/`

#### Scenario: Archive layout uses the same page and bundle paths
- **WHEN** a `.zip` notebook stores page `Projects` with subpage `Plan` and asset `diagram.png`
- **THEN** the same `Projects.md`, `Projects/Plan.md`, and `Projects/Plan/diagram.png` ZIP entry layout is used and recognized as the page tree

### Requirement: Open notebook from command line or desktop path
Cartapacio MUST accept an optional notebook folder path or `.zip` notebook file path on startup or through a single-instance open request handled by the Electron lifecycle adapter, open that workspace as the active notebook after flushing pending edits, and focus the existing window when a running instance receives the request; invalid or non-notebook paths MUST be rejected without changing the active notebook.

#### Scenario: Launch with a notebook folder argument
- **WHEN** the user runs `cartapacio /path/to/notebook` with an existing folder
- **THEN** Cartapacio opens that folder as the active notebook using the normal configuration and initial-or-last-page flow

#### Scenario: Launch with a ZIP notebook argument
- **WHEN** the user runs `cartapacio /path/to/notebook.zip` with an existing valid ZIP notebook
- **THEN** Cartapacio opens that archive workspace as the active notebook using the normal configuration and initial-or-last-page flow

#### Scenario: Running instance receives a folder path
- **WHEN** Cartapacio is already running and another invocation is started with an existing notebook folder path
- **THEN** the running window becomes active and opens that notebook instead of starting a second window

#### Scenario: Running instance receives a ZIP notebook path
- **WHEN** Cartapacio is already running and another invocation is started with an existing `.zip` notebook path
- **THEN** the running window becomes active and opens that archive workspace instead of starting a second window

#### Scenario: Invalid path leaves the current notebook intact
- **WHEN** the supplied path is missing, not a notebook folder or valid `.zip` notebook, hidden, or unreadable
- **THEN** the application reports a concise error and keeps the previous notebook or placeholder state usable

#### Scenario: Launch without a path keeps existing restore behavior
- **WHEN** Cartapacio starts with no path argument
- **THEN** it restores the last folder or archive notebook and window state as before

### Requirement: Archive initial notebook page
For an active `.zip` notebook, the application MUST restore a valid remembered last page or otherwise open the configured initial page or a namesake page resolved from the archive filename without `.zip`; if none exists, it MUST create a top-level page titled with that archive stem in Edit view.

#### Scenario: Archive configured initial page takes precedence
- **WHEN** a `.zip` notebook has a readable configured `initial_page` with a valid Cartapacio marker and also a namesake page
- **THEN** the application opens the configured page instead of the namesake page

#### Scenario: Archive namesake resolves from the ZIP stem
- **WHEN** the user opens `Travel.zip` and the archive contains a valid `Travel.md` or slug-equivalent top-level page
- **THEN** the application opens that page in Read view rather than creating one with `.zip` in its title

#### Scenario: Missing archive namesake page is created in Edit
- **WHEN** a `.zip` notebook has other pages but no top-level page matching the archive stem
- **THEN** the application creates a new top-level page titled with the archive stem, with leading level-one heading and marker header, and opens it in Edit view with the title field focused

#### Scenario: Matching archive implicit directory page opens as draft
- **WHEN** a `.zip` notebook contains a top-level directory with descendant pages matching the archive stem and no sibling `.md` content file
- **THEN** the application opens that pending page as an Edit draft without creating its `.md` entry

#### Scenario: Malformed archive namesake page is not overwritten
- **WHEN** a namesake `.md` entry exists in the archive but lacks a valid Cartapacio marker header
- **THEN** the application does not overwrite it or create a duplicate page and reports the failure

#### Scenario: Restored archive opens its initial page
- **WHEN** the application restores the last `.zip` notebook on startup
- **THEN** the archive initial-or-last-page flow runs using the same existing-or-create behavior

### Requirement: Efficient deterministic discovery and watcher setup
Notebook folder discovery MUST construct its deterministic page tree with indexed per-directory matching and no redundant subtree sorting, and MUST preserve cancellation, marker validation, hidden/ignored/symlink exclusion, and metadata-cache reuse. Desktop watcher setup MUST avoid duplicate full-tree walks and excessive per-directory watcher creation while preserving debounced event semantics.

#### Scenario: Folder-content pairing is constant-time per entry
- **WHEN** a notebook directory contains many Markdown files and subdirectories
- **THEN** scan pairs content files with same-named folders through indexed lookup rather than repeated linear searches and returns the same deterministic hierarchy

#### Scenario: Ignored and unsafe entries remain excluded
- **WHEN** directories contain hidden files, symlinks, ignored folders, malformed Markdown, or unmanaged assets
- **THEN** discovery excludes them exactly as before and never mutates or creates notebook files

#### Scenario: Watcher setup avoids duplicate traversal
- **WHEN** a large folder workspace starts watching
- **THEN** initial known-path discovery and directory attachment share one traversal or equivalent bounded work, handle watcher errors/overflow with fallback coalesced reconcile, and preserve debounce/suppression batch semantics
