# Spec Delta

## MODIFIED Requirements

### Requirement: Configured initial page
`initial_page` MUST be a relative path inside the notebook to a marker-valid `.md` page, appending `.md` when omitted; a path matching a pending page directory resolves to that draft. Absolute paths, parent traversal, empty or non-string values, non-Markdown or non-note targets, and pages inside ignored folders MUST be rejected. A valid readable configured page MUST open instead of the namesake page; missing, unreadable, or invalid configuration MUST show a toast and use the namesake fallback.

#### Scenario: Configured page with extension opens
- **WHEN** `cartapacio.toml` contains `initial_page = "home.md"` and that marker-valid page exists and is readable
- **THEN** the application opens `home.md` when activating the notebook instead of the namesake page

#### Scenario: Configured nested page without extension opens
- **WHEN** `cartapacio.toml` contains `initial_page = "Projects/Inicio"` and marker-valid `Projects/Inicio.md` exists and is readable
- **THEN** the application opens `Projects/Inicio.md` when activating the notebook

#### Scenario: Missing configured page falls back with warning
- **WHEN** `cartapacio.toml` names a page that does not exist in the notebook
- **THEN** the application shows a brief toast and uses the existing namesake initial-page behavior

#### Scenario: Unreadable configured page falls back with warning
- **WHEN** `cartapacio.toml` names an existing path that cannot be loaded as a marker-valid Cartapacio page
- **THEN** the application shows a brief toast, uses the existing namesake initial-page behavior, and does not overwrite the file

#### Scenario: Invalid initial page paths are rejected
- **WHEN** `initial_page` is absolute, contains a parent-directory component, is empty, is not a string, or targets a non-`.md` file
- **THEN** that initial-page setting is ignored with a toast, other valid settings still apply, and the namesake initial-page behavior is used

#### Scenario: Configured page inside ignored folder falls back
- **WHEN** `initial_page` names a page inside a folder listed in `ignored_folders`
- **THEN** the setting is rejected with a brief toast and the namesake initial-page behavior is used

### Requirement: Page template for new pages
The `[page] template` setting MUST name a relative readable marker-valid Cartapacio Markdown page in the notebook. When valid, every newly created page—from New Page, New Subpage, missing initial page, or journal creation—MUST keep its automatic level-one title heading and append the template page's Markdown body below it. When missing, unreadable, non-note, or inside an ignored folder, the page MUST be created with the heading only and a toast shown.

#### Scenario: Template body follows the title heading
- **WHEN** `[page] template = "Templates/Page.md"` is a marker-valid page with body `## Notes` and the user creates a page titled `Project Plan`
- **THEN** the new page body begins with `# Project Plan`, a blank line, and `## Notes`

#### Scenario: Template applies to every new-page flow
- **WHEN** a valid template is configured and the user creates a New Page, creates a New Subpage, opens a notebook whose missing initial page is created, or creates a journal note
- **THEN** each new page keeps its automatic title heading and includes the template Markdown body below it

#### Scenario: Template front matter is not copied
- **WHEN** the template page contains YAML front matter and a Markdown body
- **THEN** the new page gets its own managed front matter with the `mime` marker and copies only the template page's body below the title heading

#### Scenario: Missing template falls back with warning
- **WHEN** the configured template file no longer exists, cannot be read, or lacks a valid Cartapacio marker header
- **THEN** the page is created with its automatic title heading only and a brief toast is shown

### Requirement: Ignored folders
`ignored_folders` MUST list relative folder paths inside the notebook. Each listed folder, its sibling page content file when present, and its entire subtree MUST be excluded from page discovery, managed resource listings, the sidebar, searches, task aggregation, destination pickers, and internal links while files on disk remain untouched. Unsafe, non-string, or non-folder entries MUST be ignored with a warning.

#### Scenario: Ignored folder and its content are excluded
- **WHEN** `cartapacio.toml` lists `Archive` in `ignored_folders` and the notebook contains `Archive.md`, an `Archive/` folder with pages and assets, and nested pages inside it
- **THEN** none of those pages or managed assets appear in the sidebar, resource explorers, searches, task aggregation, or destination pickers, links to them report a missing target, and the files remain unchanged on disk

#### Scenario: Nested ignored folder keeps siblings visible
- **WHEN** `ignored_folders` contains `Projects/Drafts` while `Projects` has other subpages
- **THEN** `Projects/Drafts` and its descendants are excluded while the other `Projects` content and subpages remain visible

#### Scenario: Ignored folder change applies live
- **WHEN** the user adds a folder containing the open page to `ignored_folders` from the dialog
- **THEN** the sidebar and tasks rescan without that folder, the open page closes if it is now ignored, and the files remain unchanged

#### Scenario: Invalid ignored folder entries are skipped
- **WHEN** `ignored_folders` contains a valid relative folder alongside an absolute path, a parent traversal, or a non-string entry
- **THEN** the valid folder is ignored, the invalid entries are skipped with a warning, and other notebook settings still apply

#### Scenario: Conflicting configured paths are rejected
- **WHEN** `initial_page`, `[page] template`, or `[journal] folder` points inside a folder listed in `ignored_folders`
- **THEN** that affected setting is ignored with a warning and its default behavior is used
