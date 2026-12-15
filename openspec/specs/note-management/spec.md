# note-management Specification

## Purpose
Creates, renames, moves, and deletes notes inside a notebook while keeping note files, metadata, and the HIG interface consistent and safe.

## Requirements

### Requirement: Derive safe note file names
A page filename MUST be derived from a title segment as a slug using lowercase Unicode alphanumeric characters joined by single hyphens, dropping punctuation and path separators, with `note` as the base name when no usable characters remain. Renaming a page MUST keep its current parent and apply the same slug to its content file stem and same-named page folder.

#### Scenario: Title becomes slug filename
- **WHEN** a page titled `My First Note!` is created or renamed
- **THEN** its content file is named `my-first-note.md` and its YAML `title` keeps `My First Note!`

#### Scenario: Rename updates page folder
- **WHEN** a page titled `My First Note!` with subpages is renamed
- **THEN** its same-named subpage folder is also renamed to `my-first-note/`

#### Scenario: Title without usable characters
- **WHEN** a page title contains only punctuation or path separators
- **THEN** the slug base falls back to `note` and cannot escape the notebook folder

### Requirement: Create nested folders from note titles
A new note title MAY contain `/` or `\` separators. Each preceding segment MUST become a slugified nested page folder under the selected page or notebook root, and the final segment MUST become the page content file title. Intermediate folders MUST appear as implicit pages.

#### Scenario: Slash title creates nested folders
- **WHEN** the user creates a new note titled `foo/bar` in the notebook root or inside a page
- **THEN** missing folder `foo` is created as an implicit page under the target location, the note file is `foo/bar.md`, and its YAML `title` is `bar`

### Requirement: Create a note
The user MUST be able to create a new page content file in the notebook root or inside a chosen page's subpage folder with a title, writing its `.md` file with managed YAML front matter and opening it for editing. Creating a note MUST be rejected when either the target `.md` file or same-stem page folder already exists.

#### Scenario: Create note in the root
- **WHEN** the user creates a note in the notebook root with a title
- **THEN** a new `.md` file with valid managed front matter is written and opened in the editor

#### Scenario: Create note in a section
- **WHEN** the user creates a note while a page is selected or open
- **THEN** the new `.md` file is created inside that page's subpage folder

#### Scenario: Create collision is rejected
- **WHEN** a page with the resulting slug already exists as a `.md` file or same-stem folder
- **THEN** no file is overwritten, an inline error is shown in the active dialog, and the existing page stays unchanged

### Requirement: Create a folder
The user MUST be able to create a new folder from the main menu with `New Folder…` in the notebook root or inside the selected page's subpage folder, including nested `/` or `\` separated names whose segments are slugified. The new folder MUST appear as an implicit page in the sidebar, become selected, and open as an unmodified draft without creating a `.md` file.

#### Scenario: Create folder in the root
- **WHEN** the user creates a folder while no page is selected
- **THEN** the folder is created in the notebook root as an implicit page, appears in the sidebar, and opens as an unmodified draft without a `.md` file

#### Scenario: Create nested or section folder
- **WHEN** the user creates `foo/bar` while a page is selected
- **THEN** missing folders `foo` and `bar` are created inside that page's folder and `bar` appears under implicit page `foo` in the sidebar

#### Scenario: Folder collision is rejected
- **WHEN** the target folder or same-stem `.md` page already exists or a file blocks the path
- **THEN** no file or folder is overwritten, an inline error is shown in the dialog, and the dialog stays open

### Requirement: Sidebar page context menu
The sidebar MUST open a context menu for every page row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Note in Folder…`, `Rename…`, `Move…`, and `Delete`. Actions MUST target that page or its subtree and reuse the existing dialogs, validation, unsaved-changes guard, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens page menu
- **WHEN** the user secondary-clicks a page row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Note in Folder…`, `Rename…`, `Move…`, and `Delete` targeting that page

#### Scenario: Keyboard opens page menu
- **WHEN** a page row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Implicit directory page supports page actions
- **WHEN** the user opens the context menu on an implicit directory page
- **THEN** all page actions are available and Rename, Move, and Delete operate on that directory-backed page subtree

#### Scenario: Create subpage from page context menu
- **WHEN** the user chooses `New Note in Folder…` on a page and confirms a title
- **THEN** the note is created inside that page's subpage folder without changing the target to another selected sidebar row

#### Scenario: Context action targets clicked page
- **WHEN** the user opens the context menu on a page that is not the currently open page and chooses an action
- **THEN** the action applies to that page or subtree without changing the open editor content, except when deleting the open page or the unsaved-changes guard applies

#### Scenario: Page context action respects unsaved changes
- **WHEN** the open page has unsaved changes and the user chooses an action that needs a dialog from a page context menu
- **THEN** the Save / Discard / Cancel guard runs before the action dialog opens

### Requirement: Rename a note
The user MUST be able to rename a page; the application MUST rename its `.md` content file when present and its same-named page folder when present together in the same parent, update YAML `title` without changing body, subpage contents, or other metadata, and reject collisions or partial overwrites.

#### Scenario: Rename succeeds
- **WHEN** the user confirms a new title for an existing page
- **THEN** the page content file is renamed in place, its sidebar entry shows the new title, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages is renamed
- **THEN** its page folder is renamed with the page and all subpages remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a page backed only by a directory
- **THEN** its page folder is renamed and it remains an implicit page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error is shown in the active dialog, and the original page stays unchanged

### Requirement: Move a note
The user MUST be able to move a page to another page's subpage folder or the notebook root while preserving its content and subpages. The application MUST move the `.md` content file when present and the same-named page folder when present together, reject collisions, same-location moves, and moves into the page's own descendant.

#### Scenario: Move succeeds
- **WHEN** the user chooses a different notebook folder for a leaf page
- **THEN** the `.md` file moves to that folder and appears under its parent page or root in the sidebar

#### Scenario: Move keeps subpages together
- **WHEN** a page with subpages is moved into another page's folder
- **THEN** its content file and page folder move together and its subpages appear nested under it at the destination

#### Scenario: Open descendant follows page move
- **WHEN** a subpage of the moved page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Move collision is rejected
- **WHEN** the destination folder already contains a page with the same file or folder name
- **THEN** no file or folder is overwritten, an inline error is shown in the active dialog, and the original page stays unchanged

#### Scenario: Move into descendant is rejected
- **WHEN** the user chooses the page itself or one of its subpages as the destination for a move
- **THEN** the move is rejected inline and no file or folder is changed

### Requirement: Delete a note with undo
The user MUST be able to delete a page immediately; the application MUST snapshot and remove its `.md` content file when present and its same-named page folder recursively, update the sidebar, and show a toast with an Undo action that restores the complete page subtree unchanged if activated before the toast closes.

#### Scenario: Deleting a note offers undo
- **WHEN** the user activates Delete for a page
- **THEN** the page files are removed, its sidebar entry disappears, and a toast with an Undo action appears without a blocking confirmation dialog

#### Scenario: Deleting a page with subpages removes the subtree
- **WHEN** the user deletes a page that has subpages
- **THEN** its content file and page folder are removed and none of its subpages remain in the sidebar

#### Scenario: Deleting a page closes an open descendant
- **WHEN** a subpage of the deleted page is open in the editor
- **THEN** the editor clears and the open page selection is removed

#### Scenario: Undo restores the note
- **WHEN** the user activates Undo before the deletion toast closes
- **THEN** every file and folder of the deleted page subtree is restored at its original path with original content and metadata and its sidebar entry returns

#### Scenario: Undo conflict or failure
- **WHEN** the original path is occupied or restoring the page fails
- **THEN** error feedback is shown and the page stays deleted without overwriting another file

#### Scenario: Toast closes without undo
- **WHEN** the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted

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
New Note MUST be a leading header bar action with accessible name, header-capitalized tooltip, and `Ctrl+N`; Rename…, Move…, and Delete MUST be available in a secondary page menu in the header bar with accessible names, tooltips, and ellipses where further input is required. The page menu MUST work for open content pages and opened implicit directory pages.

#### Scenario: New Note shortcut and control
- **WHEN** the user presses `Ctrl+N` or inspects the leading header bar controls
- **THEN** the New Note dialog opens and the control has an accessible name and tooltip

#### Scenario: Secondary note menu
- **WHEN** a content page or implicit directory page is open
- **THEN** the header bar shows a Note Menu button with accessible name and tooltip containing `Rename…`, `Move…`, and `Delete`

### Requirement: Management error feedback
Validation errors MUST appear inline in the active action dialog and failures outside a dialog MUST appear as a brief toast error, while notebook entries and editor content stay consistent with disk.

#### Scenario: Failed mutation outside a dialog
- **WHEN** a note restoration or other management operation outside a dialog fails
- **THEN** a short toast error is shown, the sidebar reflects disk state, and current editor content is not lost
