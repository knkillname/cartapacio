# page-editor Specification

## Purpose

Edit Cartapacio pages in a native Markdown source view with safe, debounced
autosave and visible failure handling.

## Requirements

### Requirement: Preview and edit modes

The page state SHALL provide a preview mode and an edit mode. The edit toggle
SHALL switch between them and SHALL be available only while a page is selected.
A page SHALL open in preview mode unless the caller explicitly requests edit
mode.

#### Scenario: Opening a page

- **WHEN** a page is selected
- **THEN** the preview is visible and the edit toggle is enabled but inactive

#### Scenario: Switching to edit

- **WHEN** the edit toggle is activated
- **THEN** the source editor is visible and focused

#### Scenario: Switching back to preview

- **WHEN** the edit toggle is deactivated
- **THEN** pending edits are flushed and the preview shows the saved content

#### Scenario: No page selected

- **WHEN** no page is selected
- **THEN** the edit toggle is insensitive

### Requirement: Markdown source editing

The editor SHALL use `GtkSourceView` with a Markdown language and SHALL show the
full document, including front matter. The front-matter block SHALL be visually
distinguished. The editor SHALL support undo, redo, cut, copy, paste, and select
all.

#### Scenario: Showing the full document

- **WHEN** a page with front matter is opened in the editor
- **THEN** the buffer contains the header and the body

#### Scenario: Undo and redo

- **WHEN** an edit is made and Undo then Redo are invoked
- **THEN** the buffer returns to the edited text

#### Scenario: Select all

- **WHEN** Select All is invoked
- **THEN** the full document is selected

### Requirement: Formatting shortcuts

`Ctrl+B` SHALL wrap the selection in double asterisks and `Ctrl+I` SHALL wrap it
in single asterisks. With no selection, the markers SHALL be inserted at the
cursor with the cursor placed between them.

#### Scenario: Bolding a selection

- **WHEN** `hello` is selected and `Ctrl+B` is pressed
- **THEN** the buffer contains `**hello**`

#### Scenario: Italicizing a selection

- **WHEN** `hello` is selected and `Ctrl+I` is pressed
- **THEN** the buffer contains `*hello*`

### Requirement: Debounced autosave

Editing SHALL schedule an atomic save after a short quiet period. A newer edit
SHALL replace the pending document. Flushing SHALL write the latest document
immediately.

#### Scenario: Saving after typing

- **WHEN** the buffer changes and the debounce period elapses
- **THEN** the page file contains the edited document

#### Scenario: Saving the latest edit

- **WHEN** several edits occur before the debounce elapses
- **THEN** only the latest document is written

#### Scenario: Flushing on navigation

- **WHEN** the user navigates away while an edit is pending
- **THEN** the pending document is written before the next page is shown

#### Scenario: Flushing on close

- **WHEN** the window closes while an edit is pending
- **THEN** the pending document is written first

### Requirement: Validate before saving

The editor SHALL validate the complete document with the page predicate before
writing. A document without a valid Cartapacio header SHALL NOT replace the
file, SHALL keep the pending buffer, and SHALL reveal a banner.

#### Scenario: Removing the header

- **WHEN** the header is deleted and an autosave runs
- **THEN** the file is unchanged and a header-error banner appears

#### Scenario: Keeping the buffer

- **WHEN** validation fails
- **THEN** the editor still contains the rejected text

### Requirement: Report write failures

A failed atomic write SHALL keep the pending document and SHALL reveal a banner.
A later flush SHALL retry the save.

#### Scenario: Read-only file

- **WHEN** the page cannot be written
- **THEN** the buffer and pending document are kept and a banner appears

#### Scenario: Retrying after recovery

- **WHEN** writing becomes possible again and a flush runs
- **THEN** the pending document is saved

### Requirement: GTK-free autosave controller

The autosave controller SHALL not import GTK, Adwaita, or WebKit and SHALL be
usable without a graphical environment.

#### Scenario: Importing without GTK

- **WHEN** `cartapacio.autosave` is imported in a process without GTK
- **THEN** it imports successfully and does not load `gi`

### Requirement: Discard an edit session

While a page is in Edit mode, the header SHALL show a Discard control. Discard
SHALL cancel pending autosave, restore the document exactly as it was when the
edit session began, and return to preview. For a page created during that edit
session, Discard SHALL delete the page and return to the page shown before
creation. A failed restore SHALL keep the editor open and report the failure.

#### Scenario: Discarding edits to an existing page

- **WHEN** an existing page is edited and Discard is activated
- **THEN** the file and editor return to the document present when editing began
  and preview is shown

#### Scenario: Discarding a newly created page

- **WHEN** a page created during the current edit session is discarded
- **THEN** the page is deleted and the previously shown page returns

#### Scenario: Cancelling pending autosave

- **WHEN** Discard is activated while an autosave is pending
- **THEN** the pending document is not written and the baseline is restored

#### Scenario: Keeping the editor on failure

- **WHEN** the baseline cannot be written back
- **THEN** the editor stays open with the current text and a failure banner
  appears

#### Scenario: External change during editing

- **WHEN** the page changed on disk while it was edited and Discard is activated
- **THEN** Discard does not silently overwrite the external change and the
  conflict review remains available
