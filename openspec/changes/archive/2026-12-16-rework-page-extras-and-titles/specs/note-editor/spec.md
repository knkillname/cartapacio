# Spec Delta

## MODIFIED Requirements

### Requirement: Open a note from the sidebar
Selecting a page in the sidebar MUST open it in the content area: existing Markdown pages open in Read view, implicit directory pages open in Edit view as drafts, and the active page is indicated in the sidebar by more than color alone and an accessible selected state.

#### Scenario: Selecting a valid note
- **WHEN** the user selects a readable `.md` page in the sidebar
- **THEN** its rendered page opens in Read view showing only the rendered Markdown body without a separate static title heading, and its sidebar row shows both selected and non-color active cues

#### Scenario: Selecting an implicit directory page
- **WHEN** the user selects a sidebar page backed by a folder with no sibling `.md` file
- **THEN** an Edit view draft opens with the directory name as its title and an empty body without creating a file

#### Scenario: Switching to another note
- **WHEN** the user selects a different existing `.md` page
- **THEN** pending saves for the current page flush and the newly selected page opens in Read view and becomes the active sidebar row

### Requirement: Display note title from metadata
The application MUST display a page's YAML `title` in the sidebar and window title when its content file has front matter, falling back to the file stem for plain Markdown pages, the directory name for implicit directory pages, and `Unnamed Page N` for pages with an empty title. Read view MUST NOT render a separate title heading or title field from this metadata; any visible title in Read view comes from the Markdown body. Edit view shows the resolved title in the inline title field.

#### Scenario: YAML title is displayed
- **WHEN** a page's content file has front matter with a non-empty `title`
- **THEN** the sidebar and window title show that title instead of the raw file name, and Read view adds no separate title heading above the body

#### Scenario: Plain note uses file stem
- **WHEN** a Markdown page has no front matter
- **THEN** its display title is the file stem

#### Scenario: Implicit directory page uses directory name
- **WHEN** a page is backed only by a directory without a sibling `.md` file
- **THEN** its display title is the directory name in the sidebar and Edit view title field

#### Scenario: Untitled page uses placeholder
- **WHEN** a page has an empty title and its base path uses an `unnamed-page-N` placeholder
- **THEN** the sidebar shows `Unnamed Page N`, the Edit title field uses it as placeholder, and Read view adds no separate static title heading

#### Scenario: Read view omits static title heading
- **WHEN** a page with a YAML `title` and a body without headings is shown in Read view
- **THEN** the content area shows only the rendered Markdown body with no heading above it

### Requirement: Read-first page view
Opening an existing page MUST show the rendered Read view by default instead of the Markdown editor. Read view MUST render the page body using strict Markdown rules with enabled capability contributions, without adding a separate static title heading above the body.

#### Scenario: Existing page opens rendered
- **WHEN** the user opens a readable `.md` page from the sidebar, history, or a link
- **THEN** the content area shows the Read view with the rendered Markdown body and no separate static title heading instead of the source editor

#### Scenario: Navigation resets to Read
- **WHEN** the user is in Edit view and opens a different existing page after pending changes flush
- **THEN** the newly opened page is shown in Read view

#### Scenario: In-place page change preserves mode
- **WHEN** the open page is renamed or moved while the user is in Read or Edit view
- **THEN** the same page remains open in the same view mode

### Requirement: Read view Markdown rendering
Read view MUST render the note body using strict CommonMark rules, excluding YAML front matter from display and leaving CamelCase or bare-URL text as plain text; explicitly enabled capabilities MAY add declared embedded Markdown elements or syntax extensions inside the rendered body without changing the note file.

#### Scenario: Standard Markdown renders in Read view
- **WHEN** the page body contains headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** Read view displays each construct with its standard Markdown visual structure

#### Scenario: Front matter and CamelCase stay out of links
- **WHEN** the note has YAML front matter and its body contains `SomePageName` or a bare URL
- **THEN** Read view omits the front matter metadata and displays those words as plain text rather than links

#### Scenario: Enabled capability extends Read view
- **WHEN** an optional Read-view capability is enabled in Preferences and the page uses its supported syntax or triggers its embedded document contribution
- **THEN** Read view includes that capability's declared embedded element inside the rendered Markdown document alongside the strict Markdown baseline

#### Scenario: Edit view remains raw Markdown
- **WHEN** the user switches to Edit view with optional capabilities enabled
- **THEN** the editor shows only the original Markdown source excluding front matter and capability-rendered widgets

### Requirement: Edit page title inline
In Edit view, the page area MUST present the title as an editable single-line text field. Submitting a changed non-colliding title on Return or focus loss MUST rename the page and update its YAML `title`; `Esc` MUST restore the previous title, and an empty field MUST show `Unnamed Page N`. Read view MUST NOT show an editable title field or a separate static title heading.

#### Scenario: Commit title on Return
- **WHEN** the user edits the title field in Edit view and presses Return
- **THEN** the page file or folder and YAML `title` update to the new title and the sidebar label refreshes

#### Scenario: Commit title on focus loss
- **WHEN** the user edits the title field in Edit view and moves focus away
- **THEN** the new title is committed using the same rename and sidebar refresh flow

#### Scenario: Escape reverts title edit
- **WHEN** the user edits the title field and presses Esc before committing
- **THEN** the field restores the previous title and no file is renamed

#### Scenario: Collision shows inline error
- **WHEN** the committed title would collide with an existing page in the same folder
- **THEN** the old filename is kept, focus returns to the title field, and an inline validation message appears below the field without a dialog

#### Scenario: Clearing the title uses placeholder
- **WHEN** the user clears an existing title and commits the empty field
- **THEN** the page is renamed to the next available `unnamed-page-N` base and the empty field shows `Unnamed Page N` as its placeholder

#### Scenario: Read view has no title field
- **WHEN** a page is shown in Read view
- **THEN** no editable title field and no separate static title heading are present, and Read displays only the rendered Markdown body
