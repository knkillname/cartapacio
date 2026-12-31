# Spec Delta

## MODIFIED Requirements

### Requirement: Derive safe note file names
The filename stem MUST be the single source of truth for a page's display title, humanized as specified in scenarios. A non-empty title input MUST derive an escaped lowercase-hyphen filename slug for the content file stem and same-named page folder, keeping the current parent and falling back to `note` when empty.

#### Scenario: Title becomes slug filename
- **WHEN** a page titled `My First Note!` is created or renamed
- **THEN** its content file is named `my-first-note.md` and its displayed title is derived from that stem as `My first note`

#### Scenario: Display title comes from filename stem
- **WHEN** a notebook contains files whose stems are `Relaciones`, `Mapa_de_personalidad`, and `preferences-and-plugins`
- **THEN** their displayed titles are `Relaciones`, `Mapa de personalidad`, and `Preferences and plugins` regardless of any legacy YAML `title` value

#### Scenario: Rename updates page folder
- **WHEN** a page titled `My First Note!` with subpages is renamed
- **THEN** its same-named subpage folder is also renamed to `my-first-note/`

#### Scenario: Title without usable characters
- **WHEN** a non-empty page title contains only punctuation or path separators
- **THEN** the slug base falls back to `note` and cannot escape the notebook folder

### Requirement: Rename a note
The user MUST be able to rename an open page by committing its inline title field or rename another page through the sidebar `Rename Page` dialog. Rename MUST apply the title's escaped slug to the `.md` file when present and the same-named bundle folder when present, including assets and subpages, preserve body and non-title metadata, and reject collisions or partial overwrites. Rename MUST NOT write or update a YAML `title` field.

#### Scenario: Rename succeeds
- **WHEN** the user commits a new title for an open page or confirms a new title in the sidebar rename dialog
- **THEN** the page content file is renamed in place to the new escaped slug, its sidebar entry shows the title derived from the new filename, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages and asset files is renamed
- **THEN** its bundle folder is renamed with the page and all subpages and assets remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a pending page backed only by a directory
- **THEN** its page folder is renamed and it remains a pending page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error appears in the inline title field or active dialog, and the original page stays unchanged

### Requirement: Untitled placeholder pages
The application MUST allocate the next untitled page per parent folder using the lowest positive integer whose slug base `unnamed-page-N` is unused by both content files and page folders, display it as `Unnamed Page N`, and stop writing or relying on a YAML `title` field.

#### Scenario: First untitled page in a folder
- **WHEN** the user creates an untitled page in an empty folder
- **THEN** its page base is `unnamed-page-1`, its display title and title placeholder are `Unnamed Page 1`, and its front matter omits `title`

#### Scenario: Next untitled page increments
- **WHEN** the user creates another untitled page in the same folder while `unnamed-page-1` exists
- **THEN** its page base is `unnamed-page-2` and its display title and placeholder are `Unnamed Page 2`

#### Scenario: Collision with folder or file is avoided
- **WHEN** a page folder or content file named `unnamed-page-2` already exists
- **THEN** the next untitled page skips that number and uses the lowest unused integer

#### Scenario: Lowest free number is reused
- **WHEN** an `unnamed-page-N` page has been removed and a new untitled page is created in that folder
- **THEN** the lowest free positive integer is allocated without reusing an existing page base

#### Scenario: Clearing a title uses placeholder
- **WHEN** the user clears an existing page's title and commits the empty title
- **THEN** the page is renamed to the next available `unnamed-page-N` base and its display title becomes the matching `Unnamed Page N`

### Requirement: New pages begin with a title heading
Every newly created page MUST write a leading Markdown level-one heading into its body using the display title derived from its filename stem, including untitled pages created through `New Page` and `New Subpage`. Renaming or moving an existing page MUST NOT rewrite its body heading, and existing pages without a heading MUST remain unchanged until the user edits the body.

#### Scenario: Titled page creation writes a heading
- **WHEN** the application creates a page for the title `My First Note!`
- **THEN** its content file is `my-first-note.md` and the new Markdown body begins with the derived heading `# My first note` followed by a separated body

#### Scenario: Untitled page creation writes a placeholder heading
- **WHEN** the user creates an untitled page in a folder where the next placeholder is `Unnamed Page 1`
- **THEN** the new page body begins with `# Unnamed Page 1` and its front matter omits `title`

#### Scenario: Subpage creation writes a heading
- **WHEN** the user creates a subpage with `New Subpage`
- **THEN** the new subpage body begins with a level-one heading containing the display title derived from its placeholder filename stem

#### Scenario: Rename leaves the body heading unchanged
- **WHEN** a page whose body begins with `# Old Title` is renamed to `New Title`
- **THEN** its filename updates to `new-title.md` while the body heading remains `# Old Title`

#### Scenario: Existing pages are not retrofitted
- **WHEN** an existing page without a body heading is opened, renamed, or moved
- **THEN** its body content is not modified to add a heading
