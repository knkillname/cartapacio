# note-editor Specification

## Purpose
Opens notes from the sidebar, edits Markdown source with a strict Markdown preview toggle, saves changes safely, and guards unsaved work following GNOME HIG patterns.

## Requirements

### Requirement: Open a note from the sidebar
Selecting a page in the sidebar MUST open it in the content area, loading its Markdown body through the note codec when a content file exists or opening an editable implicit draft when it does not, with the active page indicated in the sidebar by more than color alone and by an accessible selected state.

#### Scenario: Selecting a valid note
- **WHEN** the user selects a readable `.md` page in the sidebar
- **THEN** its Markdown body opens in the editor and its sidebar row shows both selected and non-color active cues

#### Scenario: Selecting an implicit directory page
- **WHEN** the user selects a sidebar page backed by a folder with no sibling `.md` file
- **THEN** an editable draft opens with the directory name as title and an empty body without creating a file

#### Scenario: Switching to another note
- **WHEN** the user selects a different page while no unsaved changes block navigation
- **THEN** the newly selected page opens and becomes the active sidebar row

### Requirement: Display note title from metadata
The application MUST display a page's YAML `title` as its display title in the sidebar and page area when its content file has front matter, falling back to the file stem for plain Markdown pages and to the directory name for implicit directory pages.

#### Scenario: YAML title is displayed
- **WHEN** a page's content file has front matter with a `title`
- **THEN** the sidebar and page area show that title instead of the raw file name

#### Scenario: Plain note uses file stem
- **WHEN** a Markdown page has no front matter
- **THEN** its display title is the file stem

#### Scenario: Implicit directory page uses directory name
- **WHEN** a page is backed only by a directory without a sibling `.md` file
- **THEN** its display title is the directory name in the sidebar and page area

### Requirement: Malformed note error state
When a selected note has malformed YAML front matter, the content area MUST show a placeholder page with an error heading and guidance for that note and MUST NOT modify or discard its file.

#### Scenario: Opening malformed note
- **WHEN** the user selects a note whose front matter is invalid YAML
- **THEN** the content area shows an error placeholder identifying the note and the note file remains unchanged

### Requirement: Editor and preview toggle
The content area MUST let the user switch between the Markdown source editor and the rendered preview through an accessible toggle, and the preview MUST reflect the current editor content including unsaved changes for existing pages and implicit drafts.

#### Scenario: Switching to preview
- **WHEN** the user switches the content area to preview while a valid page or implicit draft is open
- **THEN** the preview shows the strict Markdown rendering of the current editor content

#### Scenario: Returning to the editor
- **WHEN** the user switches back to the editor after previewing
- **THEN** the editor still contains the same Markdown text that was shown before preview

### Requirement: Strict Markdown preview rendering
The preview MUST render the note body using strict Markdown rules, excluding YAML front matter from display and leaving CamelCase or bare-URL text as plain text.

#### Scenario: Standard Markdown renders in preview
- **WHEN** the note body contains headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** the preview displays each construct with its standard Markdown visual structure

#### Scenario: Front matter and CamelCase stay out of links
- **WHEN** the note has YAML front matter and its body contains `SomePageName` or a bare URL
- **THEN** the preview omits the front matter metadata and displays those words as plain text rather than links

### Requirement: Readable adaptive content layout
The editor and preview MUST constrain text to a readable maximum width in wide windows and MUST use system typography or relative scaling that responds to large-text settings and stays readable in high-contrast mode.

#### Scenario: Wide window readable layout
- **WHEN** the window is widened beyond a comfortable reading width with a note open
- **THEN** the editor and preview keep text within a constrained readable width instead of stretching across the whole window

#### Scenario: Large text and high contrast
- **WHEN** large text or high-contrast mode is enabled
- **THEN** editor and preview text remains readable and controls remain distinguishable without relying on color alone

### Requirement: Save note changes
The user MUST be able to save the open page through a header bar action or `Ctrl+S`, writing the current body and refreshed metadata to disk and clearing the modified state. Saving a modified implicit directory page MUST create its sibling `.md` file with managed front matter.

#### Scenario: Explicit save
- **WHEN** the user activates Save or presses `Ctrl+S` on a modified page
- **THEN** the page file is written with the current body, unknown metadata is preserved, `updated` is refreshed, and the editor no longer appears modified

#### Scenario: Save creates an implicit page file
- **WHEN** the user modifies an implicit directory page and saves it
- **THEN** the sibling `.md` file is created with the directory name as title, managed timestamps, and the current body

### Requirement: Unsaved changes guard
When the open page has unsaved changes, opening another page or closing the window MUST show an alert dialog asking to save, discard, or cancel before continuing, with Cancel first, Save as the affirmative action, Discard styled destructive and not the default, Esc cancelling, and Return never discarding changes.

#### Scenario: Switching notes with unsaved changes
- **WHEN** the user opens a different page while the current page has unsaved changes
- **THEN** the alert dialog appears with Cancel first and the application follows the chosen Save, Discard, or Cancel response

#### Scenario: Closing with unsaved changes
- **WHEN** the user tries to close the window while the open page has unsaved changes
- **THEN** the alert dialog appears and the window closes or stays open according to the chosen response

#### Scenario: Safe dialog keyboard behavior
- **WHEN** the unsaved-changes dialog is shown and the user presses Esc or Return
- **THEN** Esc cancels the action and Return activates the safe affirmative action without discarding changes

### Requirement: Accessible editor controls
The Save action and editor/preview toggle MUST expose short accessible names and header-capitalized tooltips, and header bar controls MUST change appropriately with the editor or preview state.

#### Scenario: Editor controls are accessible
- **WHEN** the editor header bar and menu controls are inspected
- **THEN** each interactive control has an accessible name and tooltip describing its action and matches the current editor or preview mode

### Requirement: Editor error feedback
When saving a page fails, the application MUST show an error dialog with a single dismiss action and keep the current editor content and modified state intact, without creating a partial or empty file for an implicit directory page.

#### Scenario: Save operation fails
- **WHEN** writing the open page fails
- **THEN** an error dialog appears and the unsaved editor content remains in place

#### Scenario: Saving an implicit draft fails
- **WHEN** writing an implicit directory page fails on its first save
- **THEN** the error dialog appears, the draft remains open and modified, and no sibling `.md` file is left created

### Requirement: Open implicit directory pages as drafts
An implicit directory page MUST open in edit mode as an unsaved draft with the directory name as title and an empty body. Opening the draft MUST NOT create its `.md` file, and the Save action and `Ctrl+S` MUST remain disabled until the draft is modified.

#### Scenario: Opening an implicit page creates no file
- **WHEN** the user selects a directory-backed page without a sibling `.md` file
- **THEN** the editor opens in edit mode with the directory title, Save is disabled, and no `.md` file is created

#### Scenario: Leaving an unedited draft creates no file
- **WHEN** the user opens an implicit page and then selects another page without editing
- **THEN** no unsaved-changes dialog appears and no `.md` file is created

### Requirement: Content-based modified state
A page MUST be considered modified only while its editor body differs from the loaded saved body. Reverting all edits MUST clear the modified state, and the unsaved-changes guard MUST run only when actual content changes remain.

#### Scenario: Reverting edits clears modified state
- **WHEN** the user edits an existing page and restores the exact original body
- **THEN** Save becomes disabled, the page is unmodified, and navigating away shows no unsaved-changes dialog or write

#### Scenario: Reverting an implicit draft writes nothing
- **WHEN** the user types into an implicit draft and then removes all text again
- **THEN** the draft remains unmodified, Save stays disabled, and no `.md` file is created

### Requirement: Lazy persistence of implicit pages
The `.md` content file for an implicit directory page MUST be created only when the user saves a modified draft. Navigating away unmodified, choosing Discard or Cancel in the unsaved-changes guard, or closing without saving MUST leave the filesystem unchanged.

#### Scenario: Discarding a modified implicit draft leaves no file
- **WHEN** the user modifies an implicit draft, attempts to open another page, and chooses Discard
- **THEN** no `.md` file is created and the other page opens

#### Scenario: Cancelling keeps the modified implicit draft
- **WHEN** the user modifies an implicit draft, attempts to open another page, and chooses Cancel
- **THEN** the modified draft stays open with its content intact and no `.md` file is created
