# Spec Delta

## REMOVED Requirements

### Requirement: Display page title from metadata
**Reason**: The filename stem is now the single source of truth for page titles, so YAML metadata no longer determines display titles.
**Migration**: Derive displayed titles from the filename stem as specified in `Display page title from filename`; legacy YAML `title` is ignored and removed on save.

## ADDED Requirements

### Requirement: Display page title from filename
Every displayed page title MUST derive from the filename stem rather than YAML metadata, using separators-to-spaces humanization with first-character capitalization, unchanged ISO dates, and `Unnamed Page N` placeholders. Legacy YAML `title` MUST be ignored for display and removed on save.

#### Scenario: Filename stem determines displayed title
- **WHEN** a page's content file is `Relaciones.md`, including when legacy front matter carries a different `title`
- **THEN** the sidebar, window title, search, tasks, properties, location suggestions, and MCP output use `Relaciones`, and Read view adds no separate title heading above the body

#### Scenario: Humanized filename title
- **WHEN** pages have stems `Mapa_de_personalidad` and `preferences-and-plugins`
- **THEN** their displayed titles are `Mapa de personalidad` and `Preferences and plugins`

#### Scenario: Pending page uses directory stem
- **WHEN** a page is pending because its directory contains descendant pages and has no sibling `.md` file
- **THEN** its display title is derived from the directory stem in the sidebar and Edit view title field

#### Scenario: Missing-link draft uses destination stem
- **WHEN** a missing-link draft is opened from a destination `new-idea.md`
- **THEN** its display title is `New idea` without creating the target file

#### Scenario: Untitled page uses placeholder
- **WHEN** a page base path uses an `unnamed-page-N` placeholder
- **THEN** the sidebar shows `Unnamed Page N`, the Edit title field uses it as placeholder, and Read view adds no separate static title heading

#### Scenario: Legacy YAML title is ignored and removed on save
- **WHEN** a page file has a legacy YAML `title` that differs from its filename and the user saves the page
- **THEN** the displayed title remains derived from the filename and the saved front matter omits `title` while preserving other metadata

#### Scenario: Read view omits static title heading
- **WHEN** a page with a body without headings is shown in Read view
- **THEN** the content area shows only the rendered Markdown body with no heading above it

## MODIFIED Requirements

### Requirement: Edit page title inline
In Edit view, the page area MUST present the title as an editable single-line text field. Submitting a changed non-colliding title on Return or focus loss MUST rename the page file or folder to the title's escaped slug and then show the title derived from that new filename; `Esc` MUST restore the previous title, and an empty field MUST show `Unnamed Page N`. Read view MUST NOT show an editable title field or a separate static title heading.

#### Scenario: Commit title on Return
- **WHEN** the user edits the title field in Edit view and presses Return
- **THEN** the page file or folder is renamed to the new title's escaped slug and the sidebar label refreshes from the new filename

#### Scenario: Commit title on focus loss
- **WHEN** the user edits the title field in Edit view and moves focus away
- **THEN** the new title is committed using the same escaped-slug rename and sidebar refresh flow

#### Scenario: Escape reverts title edit
- **WHEN** the user edits the title field and presses Esc before committing
- **THEN** the field restores the previous filename-derived title and no file is renamed

#### Scenario: Collision shows inline error
- **WHEN** the committed title would collide with an existing page in the same folder
- **THEN** the old filename is kept, focus returns to the title field, and an inline validation message appears below the field without a dialog

#### Scenario: Clearing the title uses placeholder
- **WHEN** the user clears an existing title and commits the empty field
- **THEN** the page is renamed to the next available `unnamed-page-N` base and the empty field shows `Unnamed Page N` as its placeholder

#### Scenario: Read view has no title field
- **WHEN** a page is shown in Read view
- **THEN** no editable title field and no separate static title heading are present, and Read displays only the rendered Markdown body

### Requirement: Open pending and missing-link drafts
An intermediate directory containing pages (pending page) MUST open in Edit view as an editable draft with the display title derived from the directory stem and an empty body. A relative link to a missing `.md` page MUST open an equivalent draft with the display title derived from the destination filename stem. Opening either draft MUST NOT create any `.md` file or directory.

#### Scenario: Pending page opens without creating a file
- **WHEN** the user selects a pending page backed by a directory with descendant pages but no sibling `.md` file
- **THEN** Edit view opens a draft with the humanized directory title and no `.md` file is created

#### Scenario: Leaving an unedited pending draft creates no file
- **WHEN** the user opens a pending page and then selects another page without modifying it
- **THEN** no `.md` file is created and the other page opens in Read view

#### Scenario: Missing-link draft opens in Edit without creating a file
- **WHEN** the user activates a relative link to a missing `.md` page
- **THEN** Edit view opens a draft titled from the destination filename stem without creating the target file

### Requirement: Materialize pending drafts on explicit save
The `.md` content file for a pending page or missing-link draft MUST be created only after the draft is modified and saved with Done, `Ctrl+S`, or by leaving the page or window. The created file MUST contain managed front matter with the `mime` marker, timestamps, and the user's body without writing a YAML `title` or automatically adding a body heading. Its displayed title MUST be derived from the materialized filename. Failed saves MUST leave no partial file.

#### Scenario: Saving an edited pending draft creates its file
- **WHEN** the user edits the body of a pending page draft and saves with Done or `Ctrl+S`
- **THEN** the sibling `.md` file is created with managed front matter including `mime: application/x-cartapacio-note` and the edited body, and its display title comes from the filename

#### Scenario: Saving an edited missing-link draft creates the linked file
- **WHEN** the user edits a missing-link draft and saves with Done or `Ctrl+S`
- **THEN** the `.md` file is created at the slugged target path with managed front matter and the edited body

#### Scenario: Failed first save leaves no partial file
- **WHEN** saving an edited pending or missing-link draft fails
- **THEN** no partial `.md` file remains, the draft content stays visible, and the save-failure banner is shown
