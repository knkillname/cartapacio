# notebook-configuration Specification

## Purpose
Defines the optional `cartapacio.toml` notebook configuration file, its per-key validation and fallback behavior, per-notebook settings and overrides, ignored folders, configurable journal folder and page template, format-preserving updates, and the `Notebook Settings` dialog.

## Requirements

### Requirement: Notebook configuration file
A notebook MAY contain an optional `cartapacio.toml` file at its root. The file MUST be parsed as TOML without a version field, MUST NOT appear as a notebook page, and MUST support top-level `initial_page` and `ignored_folders`, `[journal] folder`, `[page] template`, `[productivity]` layout paths, `[capabilities]`, and `[plugins]` settings. Unknown keys MUST be ignored. Opening an existing notebook without this file MUST NOT create it.

#### Scenario: Missing configuration uses defaults
- **WHEN** a notebook root has no `cartapacio.toml`
- **THEN** loading its configuration succeeds with default values and the notebook opens without creating a configuration file

#### Scenario: Configuration is not a page
- **WHEN** a notebook contains `cartapacio.toml` in its root
- **THEN** scanning the notebook does not list the configuration file as a page

#### Scenario: Unknown keys are ignored
- **WHEN** `cartapacio.toml` contains an unknown key alongside valid TOML
- **THEN** the file parses successfully without reporting that unknown key as an error

#### Scenario: Supported settings are read
- **WHEN** `cartapacio.toml` sets `initial_page`, `ignored_folders`, `[journal] folder`, `[page] template`, `[productivity]` layout paths, `[capabilities]`, and `[plugins]` with valid values
- **THEN** the loaded configuration exposes the normalized values for every supported setting

### Requirement: Per-key configuration validation
Configuration errors MUST be reported as a brief toast without modifying `cartapacio.toml`. Malformed TOML or an unreadable file MUST use defaults for every setting. In valid TOML, an invalid known value MUST ignore only that setting and apply the remaining valid settings.

#### Scenario: Invalid setting leaves other settings active
- **WHEN** `cartapacio.toml` has a valid `initial_page` and an `ignored_folders` value that is not an array of strings
- **THEN** a toast is shown, `initial_page` still applies, ignored folders use defaults, and the file is unchanged

#### Scenario: Malformed TOML uses defaults
- **WHEN** `cartapacio.toml` contains malformed TOML
- **THEN** a toast is shown, all settings use defaults, and the file remains unchanged

#### Scenario: Invalid override value is ignored
- **WHEN** `cartapacio.toml` sets a capability override to a non-boolean value
- **THEN** a toast is shown, that override is ignored while other valid settings remain active, and the file is unchanged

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

### Requirement: Notebook capability and plugin overrides
`[capabilities]` and `[plugins]` tables MAY set boolean enabled states keyed by registered identifiers. For each known capability or notebook-scoped plugin, an explicit notebook value MUST override the global default in that notebook; settings not named MUST inherit the global default. Unknown identifiers, invalid values, and overrides for global shell plugins MUST be ignored without preventing the notebook from opening.

#### Scenario: Notebook override wins over global default
- **WHEN** global Mermaid is enabled and the active notebook sets `[capabilities] mermaid = false`
- **THEN** the notebook treats Mermaid as disabled even though the global default remains enabled

#### Scenario: Unspecified setting inherits global default
- **WHEN** the active notebook has no `mermaid` override and global Mermaid is enabled
- **THEN** the open notebook applies the enabled global capability state

#### Scenario: Unknown identifiers are ignored
- **WHEN** `[capabilities]` or `[plugins]` names an identifier not present in the compiled registries
- **THEN** the entry is ignored without preventing the notebook from opening

#### Scenario: Global plugin overrides are ignored
- **WHEN** `[plugins]` sets `breadcrumbs = true` while the app-wide Breadcrumbs preference is disabled, or sets `false` while it is enabled
- **THEN** the notebook opens normally, the global preference remains unchanged, and only the app-wide preference controls breadcrumb activation

#### Scenario: Overrides apply immediately to the open notebook
- **WHEN** the user changes a notebook capability or notebook-scoped plugin override while the notebook is open
- **THEN** the Read view and shell surfaces update immediately without restarting or modifying page files

### Requirement: Notebook settings dialog
A `Notebook Settings` Vue dialog MUST open from the primary menu while a notebook is active and MUST be keyboard accessible and dismissible with Esc. It MUST present journal folder, page template, ignored folders, and generated capability and notebook-scoped plugin controls. Capability and plugin rows MUST show effective state, write an explicit override on change, and offer `Use Global Default` to remove the override.

#### Scenario: Dialog opens from the primary menu
- **WHEN** a notebook is open and the user activates `Notebook Settings`
- **THEN** an accessible modal dialog opens with notebook settings and capability/plugin groups and can be dismissed with Esc

#### Scenario: Global plugins are absent from notebook settings
- **WHEN** the Notebook Settings dialog opens while global shell plugins are registered
- **THEN** no switch row for a global shell plugin appears in its generated plugin group

#### Scenario: Action-row buttons keep compact geometry
- **WHEN** the dialog shows rows with chooser, Add, Clear, Remove, or reset buttons
- **THEN** those suffix buttons stay vertically centered within their rows instead of stretching to the full row height

#### Scenario: Inherited setting can become an override
- **WHEN** the notebook has no Mermaid override, app-wide Mermaid is enabled, and the user switches Mermaid off in the dialog
- **THEN** the switch shows off immediately, an explicit `mermaid = false` override is written, and `Use Global Default` becomes available for that row

#### Scenario: Reset returns to global default
- **WHEN** the user activates `Use Global Default` on an overridden capability or notebook-scoped plugin row
- **THEN** that override is removed from `cartapacio.toml`, the row shows the global default state, and global default changes apply again

#### Scenario: Options are chosen inside the notebook
- **WHEN** the user edits the journal folder, page template, or ignored folders
- **THEN** the dialog offers existing notebook folders or readable pages appropriate to that setting and does not accept escaping or conflicting selections

#### Scenario: First change creates configuration for an existing notebook
- **WHEN** an existing notebook has no `cartapacio.toml` and the user changes a setting in the dialog
- **THEN** the configuration file is created and the change is saved without creating it merely from opening the notebook

#### Scenario: Save failure keeps previous state
- **WHEN** writing `cartapacio.toml` from the dialog fails
- **THEN** a brief toast is shown, the file remains unchanged, and the previous effective settings stay active

### Requirement: Format-preserving configuration updates
Changes made through the `Notebook Settings` dialog MUST update `cartapacio.toml` through the host storage adapter without losing comments, formatting, unknown keys, or unrelated settings. Updates MUST be written atomically so a failed write leaves the existing file unchanged.

#### Scenario: Manual comments and unknown keys are preserved
- **WHEN** `cartapacio.toml` contains comments, custom formatting, and an unknown key and the user changes a capability override in the dialog
- **THEN** the comments, formatting, unknown key, and unrelated settings remain present and only the targeted setting changes

#### Scenario: Existing configuration is never silently replaced
- **WHEN** the dialog updates a notebook whose configuration already contains manual edits
- **THEN** those manual edits remain in the file apart from the specific setting changed in the dialog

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

### Requirement: Configurable journal folder
The `[journal] folder` setting MUST choose a relative folder path inside the notebook for new journal notes while preserving the `YYYY/MM/YYYY-MM-DD.md` layout and creating missing folders. When absent or invalid, the default `Journal` folder MUST be used. A folder inside an ignored path MUST be ignored with a warning.

#### Scenario: Configured journal folder stores notes
- **WHEN** `cartapacio.toml` sets `[journal] folder = "Diario"` and a journal note is created for 2026-12-14
- **THEN** the note is stored at `Diario/2026/12/2026-12-14.md`

#### Scenario: Default journal folder when absent or invalid
- **WHEN** `[journal] folder` is absent or invalid
- **THEN** journal notes are stored under the default `Journal` folder and an invalid value shows a toast

#### Scenario: Configured journal folder integrates with the sidebar
- **WHEN** the configured journal folder is `Diario` and a journal note exists for 2026-12-14
- **THEN** the note appears in the sidebar under `Diario`'s year and month sections and opens like any other page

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

### Requirement: Default configuration for new notebooks
When the user creates a new notebook through **New Notebook…**, the application MUST create a default `cartapacio.toml` with explicit `[journal] folder = "Journal"` and empty `ignored_folders`, commented optional examples, and no pinned capability/plugin values. Existing configuration MUST NOT be overwritten and no other config or manifest file created. Creation failure MUST leave no partial file, show a toast, and still open the notebook.

#### Scenario: New notebook gets default configuration
- **WHEN** the user creates a new notebook in an empty folder
- **THEN** `cartapacio.toml` exists in the notebook root with explicit own default settings, commented optional examples, and no pinned capability or plugin values

#### Scenario: Existing configuration is preserved
- **WHEN** the user creates a new notebook in a folder that already contains `cartapacio.toml`
- **THEN** the existing file content is left unchanged

#### Scenario: Default configuration failure is non-fatal
- **WHEN** the application cannot create `cartapacio.toml` for a new notebook
- **THEN** a brief toast is shown, no partial configuration file remains, and the notebook still opens

#### Scenario: Existing notebook open does not create config
- **WHEN** the user opens an existing notebook with **Open Notebook…** and it has no `cartapacio.toml`
- **THEN** no `cartapacio.toml` is created

### Requirement: Trash retention configuration
`cartapacio.toml` MAY contain a `[trash]` table with an optional `retention` token equal to `1h`, `1d`, `3d`, `7d`, `14d`, or `30d`; an absent value MUST mean automatic emptying off, invalid values MUST be ignored with a per-key diagnostic, and edits MUST preserve comments, formatting, unknown keys, and unrelated settings.

#### Scenario: Valid retention tokens are read
- **WHEN** `cartapacio.toml` contains `[trash] retention = "7d"` or another allowed token
- **THEN** the loaded configuration exposes that discrete retention period for the notebook

#### Scenario: Absent retention disables automatic emptying
- **WHEN** `cartapacio.toml` omits the `[trash]` table or omits `retention`
- **THEN** the loaded configuration exposes automatic Trash emptying as off (no period) and no automatic expiration runs

#### Scenario: Invalid retention value is ignored per key
- **WHEN** `cartapacio.toml` sets `retention` to `0`, a number of days outside the allowed tokens, `"2d"`, or another invalid value alongside other valid settings
- **THEN** a toast reports the invalid setting, retention falls back to off, other valid settings still apply, and the file remains unchanged

#### Scenario: Format-preserving retention updates
- **WHEN** the user enables or changes automatic emptying while `cartapacio.toml` contains comments, custom formatting, an unknown key, and unrelated settings
- **THEN** only the `[trash] retention` value is added or updated, and existing comments, formatting, unknown keys, and unrelated settings remain present

#### Scenario: Disabling automatic emptying removes the key
- **WHEN** the user turns automatic Trash emptying off
- **THEN** the `retention` key is removed from `[trash]` while comments, unknown keys, and unrelated settings are preserved, leaving automatic emptying off

#### Scenario: Failed retention write keeps previous configuration
- **WHEN** writing a retention update fails
- **THEN** a brief toast is shown, `cartapacio.toml` remains unchanged, and the previous effective retention and setting value stay active

### Requirement: Trash retention settings control
Under the generated `trash` plugin row, Notebook Settings MUST show a localized `Automatic Trash Emptying` switch and an `Empty Trash after` drop-down containing only `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, and `30 days`; enabling with no stored value MUST select `30 days`, valid changes MUST apply immediately, and the controls MUST be hidden while the `trash` plugin is inactive.

#### Scenario: Settings dialog shows stored period
- **WHEN** the user opens Notebook Settings for a notebook with an active `trash` plugin and `[trash] retention = "14d"`
- **THEN** the automatic emptying switch is on and the drop-down shows the localized `14 days` option

#### Scenario: Enabling automatic emptying selects 30 days by default
- **WHEN** neither `[trash]` nor `retention` exists and the user turns on Automatic Trash Emptying
- **THEN** the drop-down becomes enabled showing localized `30 days`, `cartapacio.toml` gains `[trash] retention = "30d"`, and automatic expiration becomes active at the next scheduled check

#### Scenario: Choosing a period updates the token
- **WHEN** the user selects `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, or `30 days` from the enabled drop-down
- **THEN** `cartapacio.toml` is updated format-preservingly with the matching token (`1h`, `1d`, `3d`, `7d`, `14d`, or `30d`) and the new threshold applies without restarting

#### Scenario: Switching automatic emptying off disables the drop-down
- **WHEN** the user turns the Automatic Trash Emptying switch off
- **THEN** the `[trash] retention` key is removed, the drop-down becomes insensitive, existing Trash entries remain, and no further automatic expiration runs

#### Scenario: Retention controls hide when Trash plugin is inactive
- **WHEN** the active notebook disables the `trash` plugin
- **THEN** the plugin row remains visible in Notebook Settings for re-enabling, while the automatic emptying switch and drop-down are hidden and stored retention remains unchanged

#### Scenario: Retention controls are keyboard accessible and localized
- **WHEN** the user navigates Notebook Settings with Tab, arrow keys, Space, and Return in any shipped locale
- **THEN** the switch and drop-down are reachable with visible focus indicators, accessible names, localized options, and logical focus order

### Requirement: Archive notebook default configuration
Creating a new `.zip` notebook through **New Notebook…** MUST store a default `cartapacio.toml` entry with explicit own defaults and no pinned capability or plugin values; existing configuration MUST NOT be overwritten, and creation failure MUST leave no partial entry or archive and show a concise error while keeping the previous notebook or placeholder usable.

#### Scenario: New ZIP notebook gets default configuration
- **WHEN** the user creates a new notebook at a new `.zip` path
- **THEN** `cartapacio.toml` exists at the archive root with explicit `[journal] folder = "Journal"`, empty `ignored_folders`, commented optional examples, and no pinned capability or plugin values

#### Scenario: New ZIP notebook stores configuration inside the archive
- **WHEN** the user creates a new `.zip` notebook path
- **THEN** the archive contains a root `cartapacio.toml` entry and no other configuration or manifest file or sidecar file is created

#### Scenario: Existing ZIP configuration is preserved
- **WHEN** the user creates or opens a notebook whose `.zip` archive already contains `cartapacio.toml`
- **THEN** the existing entry content is left unchanged

#### Scenario: Archive default configuration failure is non-fatal
- **WHEN** the application cannot create a new `.zip` notebook with its default `cartapacio.toml`
- **THEN** a brief toast error is shown, no partial configuration entry or archive remains, and the previous notebook or placeholder stays usable

#### Scenario: Existing archive open does not create config
- **WHEN** the user opens an existing `.zip` notebook with **Open Notebook…** and it has no `cartapacio.toml`
- **THEN** no `cartapacio.toml` entry is created and the archive is left unchanged
