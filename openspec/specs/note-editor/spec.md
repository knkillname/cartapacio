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
- **WHEN** the user selects a different page
- **THEN** pending saves for the current page flush and the newly selected page opens and becomes the active sidebar row

### Requirement: Display note title from metadata
The application MUST display a page's YAML `title` as its editable display title in the sidebar and page area when its content file has front matter, falling back to the file stem for plain Markdown pages, the directory name for implicit directory pages, and an `Unnamed Page N` placeholder for pages with an empty title.

#### Scenario: YAML title is displayed
- **WHEN** a page's content file has front matter with a non-empty `title`
- **THEN** the sidebar and page title field show that title instead of the raw file name

#### Scenario: Plain note uses file stem
- **WHEN** a Markdown page has no front matter
- **THEN** its display title is the file stem

#### Scenario: Implicit directory page uses directory name
- **WHEN** a page is backed only by a directory without a sibling `.md` file
- **THEN** its display title is the directory name in the sidebar and page title field

#### Scenario: Untitled page uses placeholder
- **WHEN** a page has an empty title and its base path uses an `unnamed-page-N` placeholder
- **THEN** the sidebar and empty title field show `Unnamed Page N` as the placeholder

### Requirement: Malformed note error state
When a selected note has malformed YAML front matter, the content area MUST show a placeholder page with an error heading and guidance for that note and MUST NOT modify or discard its file.

#### Scenario: Opening malformed note
- **WHEN** the user selects a note whose front matter is invalid YAML
- **THEN** the content area shows an error placeholder identifying the note and the note file remains unchanged

### Requirement: Editor and preview toggle
The content area MUST let the user switch between the Markdown source editor and the rendered preview through an accessible toggle, and the preview MUST reflect the current editor content including changes not yet flushed to disk for existing pages and implicit drafts.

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

### Requirement: Accessible editor controls
The page title field and editor/preview toggle MUST expose short accessible names and header-capitalized tooltips, and header bar controls MUST change appropriately with the editor or preview state.

#### Scenario: Editor controls are accessible
- **WHEN** the page title field and editor header bar and menu controls are inspected
- **THEN** each interactive control has an accessible name and tooltip describing its action and matches the current editor or preview mode

#### Scenario: Title field state is announced
- **WHEN** the page title field is focused, edited, or has a validation error
- **THEN** its accessible name identifies it as the page title and the validation message is available to assistive technology

### Requirement: Editor error feedback
When saving a page fails, the application MUST show a persistent banner on the page with a Retry action and keep the current editor content intact, without creating a partial or empty file for an implicit directory page.

#### Scenario: Save operation fails
- **WHEN** writing the open page fails during autosave or a manual flush
- **THEN** a persistent error banner with Retry appears and the unsaved editor content remains in place

#### Scenario: Saving an implicit draft fails
- **WHEN** writing an implicit directory page fails on its first save
- **THEN** the error banner appears, the draft remains open, no sibling `.md` file is left created, and the content is not lost

#### Scenario: Retry succeeds
- **WHEN** the user activates Retry after a save failure and writing now succeeds
- **THEN** the page is written, the error banner disappears, and the editor stays on the page

### Requirement: Open implicit directory pages as drafts
An implicit directory page MUST open as an editable draft with the directory name as its title and an empty body. Opening the draft MUST NOT create its `.md` file, and no file is created until the draft's body or title is changed and autosaved.

#### Scenario: Opening an implicit page creates no file
- **WHEN** the user selects a directory-backed page without a sibling `.md` file
- **THEN** the editor opens the draft with the directory title and no `.md` file is created

#### Scenario: Leaving an unedited draft creates no file
- **WHEN** the user opens an implicit page and then selects another page without editing it
- **THEN** no `.md` file is created and the other page opens

### Requirement: Content-based modified state
A page MUST be considered changed only while its editor body or title differs from the loaded saved values. Reverting all edits before an autosave MUST leave the page unmodified and MUST NOT write to disk.

#### Scenario: Reverting edits clears modified state
- **WHEN** the user edits an existing page and restores the exact original body and title before autosave runs
- **THEN** no write occurs and the page remains unmodified

#### Scenario: Reverting an implicit draft writes nothing
- **WHEN** the user types into an implicit draft and then removes all text again before autosave runs
- **THEN** no `.md` file is created

### Requirement: Autosave persistence of implicit pages
The `.md` content file for an implicit directory page MUST be created only when an edited draft is autosaved or flushed. Opening and leaving an unmodified draft, or failing to save, MUST leave the filesystem unchanged or leave no partial file.

#### Scenario: Autosaving an edited implicit draft creates a file
- **WHEN** the user edits the body of an implicit draft and the autosave debounce elapses
- **THEN** the sibling `.md` file is created with managed front matter and the current body

#### Scenario: Failed first save leaves no file
- **WHEN** autosaving an edited implicit draft fails
- **THEN** no partial `.md` file remains and the draft content and error banner stay visible

### Requirement: Edit page title inline
The page area MUST present the title as an editable single-line text field. Submitting a changed non-colliding title on Return or focus loss MUST rename the page and update its YAML `title`; `Esc` MUST restore the previous title, and an empty field MUST show the page's `Unnamed Page N` placeholder.

#### Scenario: Commit title on Return
- **WHEN** the user edits the title field and presses Return
- **THEN** the page file or folder and YAML `title` update to the new title and the sidebar label refreshes

#### Scenario: Commit title on focus loss
- **WHEN** the user edits the title field and moves focus away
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

### Requirement: Autosave page changes
The application MUST automatically save body changes after a short debounce without an explicit Save button, refreshing `updated` and preserving unknown metadata, and MUST keep `Ctrl+S` as an explicit shortcut to flush pending changes immediately.

#### Scenario: Body edit autosaves
- **WHEN** the user edits the Markdown body and pauses until the debounce elapses
- **THEN** the page is written with the current body, refreshed `updated`, and preserved unknown metadata without user action

#### Scenario: Ctrl+S flushes immediately
- **WHEN** the user presses `Ctrl+S` while changes are pending
- **THEN** pending changes are written immediately instead of waiting for the debounce

#### Scenario: No explicit Save control
- **WHEN** a page is open in the editor
- **THEN** the header bar does not show a Save button and no successful-save toast is displayed

### Requirement: Flush pending changes before leaving
Before opening another page or notebook, switching to the tasks view, navigating history, or closing the window, the application MUST flush pending body and title changes without showing a Save / Discard / Cancel dialog. If the flush fails, the application MUST keep the window or page in place and show the save-failure banner.

#### Scenario: Navigating with pending changes flushes
- **WHEN** the user opens another page or the tasks view while a body edit is still within the debounce interval
- **THEN** the pending change is saved first and navigation proceeds without a dialog

#### Scenario: Closing with pending changes flushes
- **WHEN** the user closes the window while a body edit is still within the debounce interval
- **THEN** the pending change is flushed before the window closes

#### Scenario: Failed flush blocks silent loss
- **WHEN** flushing pending changes fails during navigation or window close
- **THEN** the current page or window stays open, the editor content remains intact, and the save-failure banner with Retry is shown
