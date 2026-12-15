# note-management Specification

## Purpose
Creates, renames, moves, and deletes notes inside a notebook while keeping note files, metadata, and the HIG interface consistent and safe.

## Requirements

### Requirement: Derive safe note file names
A note's filename MUST be derived from a title segment as a slug using lowercase Unicode alphanumeric characters joined by single hyphens, dropping punctuation and path separators, with `note` as the base name when no usable characters remain. A renamed note MUST keep its current folder and drop path separators from its filename slug.

#### Scenario: Title becomes slug filename
- **WHEN** a note titled `My First Note!` is created or renamed
- **THEN** its file is named `my-first-note.md` and its YAML `title` keeps `My First Note!`

#### Scenario: Title without usable characters
- **WHEN** a note title contains only punctuation or path separators
- **THEN** the slug base falls back to `note` and cannot escape the notebook folder

### Requirement: Create nested folders from note titles
A new note title MAY contain `/` or `\` separators. Each preceding segment MUST become a slugified nested folder under the selected section, and the final segment MUST become the note title.

#### Scenario: Slash title creates nested folders
- **WHEN** the user creates a new note titled `foo/bar` in the notebook root or a section
- **THEN** missing folder `foo` is created under the target section, the note file is `foo/bar.md`, and its YAML `title` is `bar`

### Requirement: Create a note
The user MUST be able to create a new note in the notebook root or inside a chosen section with a title, writing its `.md` file with managed YAML front matter and opening it for editing.

#### Scenario: Create note in the root
- **WHEN** the user creates a note in the notebook root with a title
- **THEN** a new `.md` file with valid managed front matter is written and opened in the editor

#### Scenario: Create note in a section
- **WHEN** the user creates a note while a section is selected
- **THEN** the new `.md` file is created inside that section's folder

#### Scenario: Create collision is rejected
- **WHEN** a note with the resulting file name already exists in the target folder
- **THEN** no file is overwritten, an inline error is shown in the active dialog, and the existing note stays unchanged

### Requirement: Create a folder
The user MUST be able to create a new folder from the main menu with `New Folder…` in the notebook root or inside the selected section, including nested `/` or `\` separated names whose segments are slugified. The new folder MUST appear in the sidebar and become the selected section.

#### Scenario: Create folder in the root
- **WHEN** the user creates a folder while no section is selected
- **THEN** the folder is created in the notebook root, appears in the sidebar, and is selected

#### Scenario: Create nested or section folder
- **WHEN** the user creates `foo/bar` while a section is selected
- **THEN** missing folders `foo` and `bar` are created inside that section and `bar` appears under `foo` in the sidebar

#### Scenario: Folder collision is rejected
- **WHEN** the target folder already exists or a file blocks the path
- **THEN** no file or folder is overwritten, an inline error is shown in the dialog, and the dialog stays open

### Requirement: Sidebar note context menu
The sidebar MUST open a context menu for a note row from secondary click or the keyboard Menu key / `Shift+F10`, containing `Rename…`, `Move…`, and `Delete`. The menu MUST target the note row that opened it and MUST reuse the existing note action dialogs, validation, unsaved-changes guard, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens context menu
- **WHEN** the user secondary-clicks a note row in the sidebar
- **THEN** a context menu anchored to that row opens with `Rename…`, `Move…`, and `Delete` and targets that note

#### Scenario: Keyboard opens context menu
- **WHEN** a note row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens for that note and is operable with arrow keys, Return, and Esc

#### Scenario: Context action targets the clicked note
- **WHEN** the user opens the context menu on a note that is not the currently open note and chooses an action
- **THEN** the action applies to that note without changing the open editor content, except that deleting the open note or a guarded change follows the existing open-note behavior

#### Scenario: Context actions match the note menu
- **WHEN** the user chooses `Rename…`, `Move…`, or `Delete` from the context menu
- **THEN** the existing rename, move, or delete flow runs for the target note with the same dialogs, inline validation, Save / Discard / Cancel guard when the open note has unsaved changes, undo toast, sidebar refresh, and error feedback as the header bar Note Menu

### Requirement: Sidebar folder context menu
The sidebar MUST open a context menu for a folder row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Note in Folder…`. Choosing it MUST open the New Note dialog targeting that folder.

#### Scenario: Folder context menu opens
- **WHEN** the user secondary-clicks a folder row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Note in Folder…` targeting that folder

#### Scenario: Keyboard opens folder context menu
- **WHEN** a folder row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same folder context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Create note from folder context menu
- **WHEN** the user chooses `New Note in Folder…` and confirms a title
- **THEN** the note is created inside that folder, without changing the folder target to another selected sidebar row

#### Scenario: Folder context action respects unsaved changes
- **WHEN** the open note has unsaved changes and the user chooses `New Note in Folder…` from a folder context menu
- **THEN** the Save / Discard / Cancel guard runs before the New Note dialog opens

### Requirement: Rename a note
The user MUST be able to rename a note; the application MUST rename its `.md` file in the same folder and update its YAML `title` without changing the body or other metadata fields.

#### Scenario: Rename succeeds
- **WHEN** the user confirms a new title for an existing note
- **THEN** the note file is renamed in place, its sidebar entry shows the new title, and its body and other metadata stay unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a note with the resulting file name already exists in the folder
- **THEN** no file is overwritten, an inline error is shown in the active dialog, and the original note stays unchanged

### Requirement: Move a note
The user MUST be able to move a note to another folder within the notebook while preserving its content and metadata.

#### Scenario: Move succeeds
- **WHEN** the user chooses a different notebook folder for a note
- **THEN** the `.md` file moves to that folder and appears under its section in the sidebar

#### Scenario: Move collision is rejected
- **WHEN** the destination folder already contains a file with the same name
- **THEN** no file is overwritten, an inline error is shown in the active dialog, and the original note stays unchanged

### Requirement: Delete a note with undo
The user MUST be able to delete a note immediately; the application MUST remove its file, update the sidebar, and show a toast with an Undo action that restores the note unchanged if activated before the toast closes.

#### Scenario: Deleting a note offers undo
- **WHEN** the user activates Delete for a note
- **THEN** the note file is removed, its sidebar entry disappears, and a toast with an Undo action appears without a blocking confirmation dialog

#### Scenario: Undo restores the note
- **WHEN** the user activates Undo before the deletion toast closes
- **THEN** the file is restored at its original path with its original content and metadata and its sidebar entry returns

#### Scenario: Undo conflict or failure
- **WHEN** the original path is occupied or restoring the file fails
- **THEN** error feedback is shown and the note stays deleted without overwriting another file

#### Scenario: Toast closes without undo
- **WHEN** the deletion toast expires or is dismissed without activating Undo
- **THEN** the note remains deleted

### Requirement: HIG action dialogs
New Note, New Folder, Rename, and Move MUST use modal action dialogs with a heading, Cancel before the affirmative button, a specific affirmative label, initial keyboard focus on the first control, Esc cancelling, and Return activating the affirmative action unless it is destructive.

#### Scenario: Dialog button order and keyboard behavior
- **WHEN** a New Note, New Folder, Rename, or Move dialog is open
- **THEN** Cancel appears before the affirmative button, the first control has focus, Esc cancels without changing files, and Return performs the affirmative action

#### Scenario: Inline validation stays in the dialog
- **WHEN** creating a folder, creating a note, or renaming a note produces a validation or collision error
- **THEN** an inline error appears in that dialog without stacking another dialog, the dialog stays open, and no file is overwritten

#### Scenario: Move folder selection
- **WHEN** the Move dialog opens
- **THEN** notebook folders including the root are listed for selection and keyboard navigation

### Requirement: Accessible note management actions
New Note MUST be a leading header bar action with accessible name, header-capitalized tooltip, and `Ctrl+N`; Rename…, Move…, and Delete MUST be available in a secondary note menu in the header bar with accessible names, tooltips, and ellipses where further input is required.

#### Scenario: New Note shortcut and control
- **WHEN** the user presses `Ctrl+N` or inspects the leading header bar controls
- **THEN** the New Note dialog opens and the control has an accessible name and tooltip

#### Scenario: Secondary note menu
- **WHEN** a note is open
- **THEN** the header bar shows a Note Menu button with accessible name and tooltip containing `Rename…`, `Move…`, and `Delete`

### Requirement: Management error feedback
Validation errors MUST appear inline in the active action dialog and failures outside a dialog MUST appear as a brief toast error, while notebook entries and editor content stay consistent with disk.

#### Scenario: Failed mutation outside a dialog
- **WHEN** a note restoration or other management operation outside a dialog fails
- **THEN** a short toast error is shown, the sidebar reflects disk state, and current editor content is not lost
