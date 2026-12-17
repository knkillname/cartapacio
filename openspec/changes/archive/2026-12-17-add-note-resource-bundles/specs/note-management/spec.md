# Spec Delta

## MODIFIED Requirements

### Requirement: Sidebar page context menu
The sidebar MUST open a context menu for every page row from secondary click or the keyboard Menu key / `Shift+F10`, containing `New Subpage`, `Rename…`, `Move…`, `Properties`, and `Delete`. Actions MUST target that page or its subtree and reuse pending-save saving, validation, undo toast, feedback, and sidebar refresh.

#### Scenario: Secondary click opens page menu
- **WHEN** the user secondary-clicks a page row in the sidebar
- **THEN** a context menu anchored to that row opens with `New Subpage`, `Rename…`, `Move…`, `Properties`, and `Delete` targeting that page

#### Scenario: Keyboard opens page menu
- **WHEN** a page row has keyboard focus and the user presses the Menu key or `Shift+F10`
- **THEN** the same context menu opens and is operable with arrow keys, Return, and Esc

#### Scenario: Implicit directory page supports page actions
- **WHEN** the user opens the context menu on a pending page directory
- **THEN** all page actions are available and Rename, Move, Properties, and Delete operate on that directory-backed page and its subtree

#### Scenario: Create subpage from page context menu
- **WHEN** the user chooses `New Subpage` on a page
- **THEN** the next unnamed page is created inside that page's subpage folder and opened without changing the target to another selected sidebar row

#### Scenario: Context action targets clicked page
- **WHEN** the user opens the context menu on a page that is not the currently open page and chooses an action
- **THEN** the action applies to that page or subtree without changing the open editor content, except when deleting the open page or a pending save must be saved like Done first, and Properties opens for the clicked page without switching pages

#### Scenario: Page context action respects unsaved changes
- **WHEN** the open page has pending changes and the user chooses an action that needs a dialog from a page context menu, including Properties
- **THEN** pending changes are saved like Done before the action dialog opens and no Save / Discard / Cancel dialog is shown

### Requirement: Rename a note
The user MUST be able to rename an open page by committing its inline title field or rename another page through the sidebar `Rename Page` dialog. Rename MUST rename the `.md` file when present and the same-named bundle folder when present, including assets and subpages, update YAML `title` when a content file exists, preserve body and metadata, and reject collisions or partial overwrites.

#### Scenario: Rename succeeds
- **WHEN** the user commits a new title for an open page or confirms a new title in the sidebar rename dialog
- **THEN** the page content file is renamed in place, its sidebar entry shows the new title, and its body and other metadata stay unchanged

#### Scenario: Rename keeps subpages attached
- **WHEN** a page with subpages and asset files is renamed
- **THEN** its bundle folder is renamed with the page and all subpages and assets remain nested under it

#### Scenario: Rename implicit directory page
- **WHEN** the user renames a pending page backed only by a directory
- **THEN** its page folder is renamed and it remains a pending page without a `.md` file

#### Scenario: Open descendant follows page rename
- **WHEN** a subpage of the renamed page is open in the editor
- **THEN** the open page follows to its new path with its content unchanged

#### Scenario: Rename collision is rejected
- **WHEN** a page with the resulting file or folder name already exists in the parent folder
- **THEN** no file or folder is overwritten, an inline error appears in the inline title field or active dialog, and the original page stays unchanged

### Requirement: Move a note
The user MUST be able to move a page through the `Move Page` dialog to another page's subpage folder or the notebook root while preserving its content, subpages, and assets. The application MUST move the `.md` content file when present and the same-named bundle folder when present together, reject collisions, same-location moves, and moves into the page's own descendant.

#### Scenario: Move succeeds
- **WHEN** the user chooses a different notebook folder for a leaf page
- **THEN** the `.md` file moves to that folder and appears under its parent page or root in the sidebar

#### Scenario: Move keeps subpages together
- **WHEN** a page with subpages and assets is moved into another page's folder
- **THEN** its content file and bundle folder move together and its subpages and assets appear nested under it at the destination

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
The user MUST be able to delete a page immediately; the application MUST snapshot and remove its `.md` content file when present and its same-named bundle folder recursively including assets and subpages, update the sidebar, and show a `Page deleted` toast with an Undo action that restores the complete page subtree unchanged if activated before the toast closes.

#### Scenario: Deleting a note offers undo
- **WHEN** the user activates Delete for a page
- **THEN** the page files are removed, its sidebar entry disappears, and a toast with a `Page deleted` message and an Undo action appears without a blocking confirmation dialog

#### Scenario: Deleting a page with subpages removes the subtree
- **WHEN** the user deletes a page that has subpages and asset files in its bundle
- **THEN** its content file and bundle folder are removed, including a pending page directory, and none of its subpages, assets, or sidebar entries remain

#### Scenario: Deleting a page closes an open descendant
- **WHEN** a subpage of the deleted page is open in the editor
- **THEN** the editor clears and the open page selection is removed

#### Scenario: Undo restores the note
- **WHEN** the user activates Undo before the deletion toast closes
- **THEN** every file and folder of the deleted page subtree, including assets, is restored at its original path with original content and metadata and its sidebar entry returns

#### Scenario: Undo conflict or failure
- **WHEN** the original path is occupied or restoring the page fails
- **THEN** error feedback is shown and the page stays deleted without overwriting another file

#### Scenario: Toast closes without undo
- **WHEN** the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted
