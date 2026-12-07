# attachments Specification

## Purpose

Add files to a page namespace, link them from Markdown, and present them safely in the preview and editor.

## Requirements

### Requirement: Collision-safe attachment destination

The application SHALL place attachments inside the owning page's namespace and
SHALL choose a free name. When a name is taken, it SHALL append a numeric suffix
before the extension. It SHALL reject empty names, path separators, hidden
names, and Markdown files.

#### Scenario: Choosing a free name

- **WHEN** `pic.png` is added and no such file exists
- **THEN** the destination is `PageName/pic.png`

#### Scenario: Handling a duplicate

- **WHEN** `pic.png` already exists
- **THEN** the destination is `PageName/pic-2.png`

#### Scenario: Rejecting unsafe names

- **WHEN** the name is empty, contains a slash, is hidden, or ends in `.md`
- **THEN** the addition fails without writing

### Requirement: Copy attachments atomically

The application SHALL create a missing page namespace and copy the source file
without exposing a partial destination. A failed copy SHALL leave no attachment.

#### Scenario: Creating the namespace

- **WHEN** a page has no namespace directory
- **THEN** adding an attachment creates it

#### Scenario: Copying a file

- **WHEN** an attachment is added
- **THEN** the bytes match the source and the source file is unchanged

### Requirement: Add Attachment action

`win.add-attachment` SHALL open a file dialog and add the chosen file to the
current page. The action SHALL do nothing for sections and empty selections.

#### Scenario: Adding through the dialog

- **WHEN** the user chooses a file
- **THEN** the file is copied into the page namespace and an "Attachment Added" toast appears

#### Scenario: Running on a section

- **WHEN** the action runs without a page
- **THEN** no dialog opens and no file is copied

### Requirement: Markdown link insertion

After adding an attachment the application SHALL insert a Markdown link into the
page source and open the page in Edit mode. Images SHALL use image syntax and
other files SHALL use link syntax. The link SHALL be relative to the page file.

#### Scenario: Inserting an image

- **WHEN** `pic.png` is added to `Home`
- **THEN** `![pic.png](Home/pic.png)` is inserted and the page is in Edit mode

#### Scenario: Inserting another file

- **WHEN** `report.pdf` is added to `Projects/Notes`
- **THEN** `[report.pdf](Notes/report.pdf)` is inserted

#### Scenario: Inserting at the cursor

- **WHEN** the editor cursor is inside the document
- **THEN** the link is inserted there

### Requirement: Drag-and-drop

The editor and preview SHALL accept dropped files and add each one to the
current page. The Add Attachment action SHALL remain the keyboard-accessible
alternative.

#### Scenario: Dropping a file

- **WHEN** a file is dropped on the editor
- **THEN** it is copied and linked like a file chosen from the dialog

### Requirement: Large-copy progress

Copies at or above the size threshold SHALL show a progress bar while they run
and SHALL hide it on completion or failure. Smaller copies SHALL not show it.

#### Scenario: Copying a large file

- **WHEN** a file above the threshold is added
- **THEN** the progress bar is visible during the copy and hidden afterwards

#### Scenario: Copying a small file

- **WHEN** a file below the threshold is added
- **THEN** the progress bar stays hidden

### Requirement: Preview and opening

Image attachments SHALL render in the preview. Activating a non-page internal
file link SHALL open it with the default application. Missing paths SHALL still
report that the page was not found.

#### Scenario: Rendering an image

- **WHEN** a page body links an image in its namespace
- **THEN** the preview shows the image

#### Scenario: Opening an attachment

- **WHEN** a preview link points at an existing non-Markdown file
- **THEN** the default application opens it

#### Scenario: Following a page link

- **WHEN** a preview link points at a Markdown page
- **THEN** the page opens in the reader
