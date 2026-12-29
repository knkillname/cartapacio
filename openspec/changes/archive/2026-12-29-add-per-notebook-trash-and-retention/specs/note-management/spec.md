## MODIFIED Requirements

### Requirement: Delete a note with undo
The user MUST be able to delete a page immediately. With the notebook's `trash` plugin active, the application MUST persist the page in notebook Trash and remove its content file and bundle subtree; with it inactive, files are removed without persistent Trash and Undo uses only an in-memory snapshot while the toast is visible. Both update the sidebar and show `Page deleted` with Undo restoring the subtree unchanged before the toast closes.

#### Scenario: Deleting a note offers undo
- **WHEN** the user activates Delete for a page with the `trash` plugin active
- **THEN** the page files are removed, its sidebar entry disappears, a persistent Trash entry is stored in the notebook, and a toast with a `Page deleted` message and an Undo action appears without a blocking confirmation dialog

#### Scenario: Deleting a page with subpages removes the subtree
- **WHEN** the user deletes a page that has subpages and asset files in its bundle
- **THEN** its content file and bundle folder are removed, including a pending page directory, and none of its subpages, assets, or sidebar entries remain

#### Scenario: Deleting a page closes an open descendant
- **WHEN** a subpage of the deleted page is open in the editor
- **THEN** the editor clears and the open page selection is removed

#### Scenario: Undo restores the note
- **WHEN** the user activates Undo before the deletion toast closes
- **THEN** every file and folder of the deleted page subtree, including assets, is restored at its original path with original content and metadata and its sidebar entry returns

#### Scenario: Inactive plugin deletion uses memory-only undo
- **WHEN** the `trash` plugin is inactive and the user deletes a page
- **THEN** files are removed without writing `.cartapacio/trash/`, a `Page deleted` toast appears, and Undo before the toast closes restores the complete subtree exactly

#### Scenario: Undo conflict or failure
- **WHEN** the original path is occupied or restoring the page fails
- **THEN** error feedback is shown and the page stays deleted without overwriting another file

#### Scenario: Toast closes without undo
- **WHEN** the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted

#### Scenario: Toast closes without undo with active plugin
- **WHEN** the `trash` plugin is active and the deletion toast expires or is dismissed without activating Undo
- **THEN** the page remains deleted and its persistent Trash entry remains listed and restorable

#### Scenario: Toast closes without undo with inactive plugin
- **WHEN** the `trash` plugin is inactive and the deletion toast expires or is dismissed without activating Undo
- **THEN** the in-memory snapshot is discarded, the page remains permanently deleted, and no Trash entry exists
