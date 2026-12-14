# note-editor Specification

## Purpose
Opens notes from the sidebar, edits Markdown source with a strict Markdown preview toggle, saves changes safely, and guards unsaved work following GNOME HIG patterns.

## Requirements

### Requirement: Open a note from the sidebar
Selecting a note in the sidebar MUST load it through the note codec and show its Markdown body in the content area, with the active note indicated in the sidebar by more than color alone and by an accessible selected state.

#### Scenario: Selecting a valid note
- **WHEN** the user selects a readable `.md` note in the sidebar
- **THEN** its Markdown body opens in the editor and its sidebar row shows both selected and non-color active cues

#### Scenario: Switching to another note
- **WHEN** the user selects a different note while no unsaved changes block navigation
- **THEN** the newly selected note opens and becomes the active sidebar row

### Requirement: Display note title from metadata
The application MUST display a note's YAML `title` as its display title in the sidebar and note area, falling back to the file stem for plain Markdown notes without front matter.

#### Scenario: YAML title is displayed
- **WHEN** a note has front matter with a `title`
- **THEN** the sidebar and note area show that title instead of the raw file name

#### Scenario: Plain note uses file stem
- **WHEN** a note has no front matter
- **THEN** its display title is the file stem

### Requirement: Malformed note error state
When a selected note has malformed YAML front matter, the content area MUST show a placeholder page with an error heading and guidance for that note and MUST NOT modify or discard its file.

#### Scenario: Opening malformed note
- **WHEN** the user selects a note whose front matter is invalid YAML
- **THEN** the content area shows an error placeholder identifying the note and the note file remains unchanged

### Requirement: Editor and preview toggle
The content area MUST let the user switch between the Markdown source editor and the rendered preview through an accessible toggle, and the preview MUST reflect the current editor content including unsaved changes.

#### Scenario: Switching to preview
- **WHEN** the user switches the content area to preview while a valid note is open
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
The user MUST be able to save the open note through a header bar action or `Ctrl+S`, writing the current body and refreshed metadata to disk and clearing the modified state.

#### Scenario: Explicit save
- **WHEN** the user activates Save or presses `Ctrl+S` on a modified note
- **THEN** the note file is written with the current body, unknown metadata is preserved, `updated` is refreshed, and the editor no longer appears modified

### Requirement: Unsaved changes guard
When the open note has unsaved changes, opening another note or closing the window MUST show an alert dialog asking to save, discard, or cancel before continuing, with Cancel first, Save as the affirmative action, Discard styled destructive and not the default, Esc cancelling, and Return never discarding changes.

#### Scenario: Switching notes with unsaved changes
- **WHEN** the user opens a different note while the current note has unsaved changes
- **THEN** the alert dialog appears with Cancel first and the application follows the chosen Save, Discard, or Cancel response

#### Scenario: Closing with unsaved changes
- **WHEN** the user tries to close the window while the open note has unsaved changes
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
When saving a note fails, the application MUST show an error dialog with a single dismiss action and keep the current editor content and modified state intact.

#### Scenario: Save operation fails
- **WHEN** writing the open note fails
- **THEN** an error dialog appears and the unsaved editor content remains in place
