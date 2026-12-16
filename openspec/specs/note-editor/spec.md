# note-editor Specification

## Purpose
Opens notes from the sidebar, edits Markdown source with a strict Markdown preview toggle, saves changes safely, and guards unsaved work following GNOME HIG patterns.

## Requirements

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

### Requirement: Malformed note error state
When a selected note has malformed YAML front matter, the content area MUST show a placeholder page with an error heading and guidance for that note and MUST NOT modify or discard its file.

#### Scenario: Opening malformed note
- **WHEN** the user selects a note whose front matter is invalid YAML
- **THEN** the content area shows an error placeholder identifying the note and the note file remains unchanged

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

### Requirement: Read and edit mode controls
The header bar MUST show a visible labelled mode button: pencil icon plus `Edit` in Read view and check icon plus `Done` in Edit view. The button MUST have header-capitalized tooltips and accessible names, and `Ctrl+E` MUST toggle between Read and Edit without discarding editor content.

#### Scenario: Read header shows Edit
- **WHEN** a page is shown in Read view with no error or tasks page active
- **THEN** the header bar shows a visible `Edit` button with tooltip `Edit Markdown` and accessible name `Edit Page`, and activating it opens Edit view with the current page content preserved

#### Scenario: Edit header shows Done
- **WHEN** a page is shown in Edit view
- **THEN** the header bar shows a visible `Done` button with tooltip `Finish Editing` and accessible name `Done Editing`

#### Scenario: Ctrl+E toggles mode
- **WHEN** the user presses `Ctrl+E` in Read view
- **THEN** Edit view opens with the current content preserved; when pressed in Edit view it follows the same flush-and-return behavior as Done

### Requirement: Readable adaptive content layout
The editor and preview MUST constrain text to a readable maximum width in wide windows and MUST use system typography or relative scaling that responds to large-text settings and stays readable in high-contrast mode.

#### Scenario: Wide window readable layout
- **WHEN** the window is widened beyond a comfortable reading width with a note open
- **THEN** the editor and preview keep text within a constrained readable width instead of stretching across the whole window

#### Scenario: Large text and high contrast
- **WHEN** large text or high-contrast mode is enabled
- **THEN** editor and preview text remains readable and controls remain distinguishable without relying on color alone

### Requirement: Accessible editor controls
The title field and Read/Edit header controls MUST expose short accessible names and header-capitalized tooltips, and header bar controls MUST change appropriately between Read and Edit modes. The Read view MUST expose an accessible name identifying the page content.

#### Scenario: Editor controls are accessible
- **WHEN** the page title field, Read view, and header bar controls are inspected
- **THEN** each interactive control has an accessible name and tooltip describing its action and matches the current Read or Edit mode

#### Scenario: Title field state is announced
- **WHEN** the page title field is focused, edited, or has a validation error in Edit view
- **THEN** its accessible name identifies it as the page title and the validation message is available to assistive technology

#### Scenario: Read view is accessible
- **WHEN** a page is shown in Read view
- **THEN** the reading surface exposes the accessible name `Page content`, keeps text selectable, supports keyboard scrolling, and keeps links keyboard-operable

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
An implicit directory page MUST open in Edit view as an editable draft with the directory name as its title and an empty body. Opening the draft MUST NOT create its `.md` file, and no file is created until the draft's body or title is changed and autosaved.

#### Scenario: Opening an implicit page creates no file
- **WHEN** the user selects a directory-backed page without a sibling `.md` file
- **THEN** Edit view opens the draft with the directory title and no `.md` file is created

#### Scenario: Leaving an unedited draft creates no file
- **WHEN** the user opens an implicit page and then selects another page without editing it
- **THEN** no `.md` file is created and the other page opens in Read view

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

### Requirement: New pages open in Edit mode
Creating a new page or opening an implicit directory draft MUST open the page in Edit view. `New Page` MUST focus its inline title field. When opening a notebook without a matching namesake page, the newly created initial page MUST open in Edit view with its inline title field focused.

#### Scenario: New note opens in Edit
- **WHEN** the user activates `New Page`
- **THEN** the new unnamed page opens in Edit view with its title field focused

#### Scenario: New folder draft opens in Edit
- **WHEN** the user opens an implicit directory page
- **THEN** the page opens in Edit view as an editable draft without creating a `.md` file

#### Scenario: Missing initial notebook page opens in Edit
- **WHEN** the user opens a notebook with no namesake top-level page
- **THEN** the newly created initial page opens in Edit view with its title field focused

### Requirement: Finish editing flushes pending changes
Activating Done or pressing `Ctrl+E` in Edit view MUST flush pending body and title changes before switching to Read view. A successful flush MUST render the current content in Read view; a failed flush MUST keep Edit view open with the save-failure banner and Retry action.

#### Scenario: Done saves and shows Read view
- **WHEN** the user activates Done or `Ctrl+E` in Edit view while changes are pending
- **THEN** pending changes are written before Read view renders the current content

#### Scenario: Failed flush keeps Edit view
- **WHEN** flushing pending changes while leaving Edit view fails
- **THEN** Edit view stays open with the current content intact and the save-failure banner with Retry visible
