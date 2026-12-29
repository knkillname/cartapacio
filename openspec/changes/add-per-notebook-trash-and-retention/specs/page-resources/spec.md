## MODIFIED Requirements

### Requirement: Delete a resource with undo
Deleting a resource MUST remove it from the page bundle and show a `Resource deleted` toast with Undo restoring exact bytes at its original path before the toast closes. With the `trash` plugin active, the snapshot MUST persist in notebook Trash and successful Undo MUST consume that entry; with it inactive, Undo MUST use only an in-memory snapshot discarded when the toast closes. Failed restore MUST show an error and never overwrite another file.

#### Scenario: Delete removes the asset and offers undo
- **WHEN** the user deletes an asset from the Resource Explorer
- **THEN** the file is removed, the explorer updates, and a `Resource deleted` toast with `Undo` appears

#### Scenario: Active plugin persists the deleted resource
- **WHEN** the `trash` plugin is active and the user deletes a resource
- **THEN** the exact bytes are stored under `.cartapacio/trash/entries/<id>/` before removal, and a successful Undo removes that Trash entry

#### Scenario: Inactive plugin uses memory-only undo
- **WHEN** the `trash` plugin is inactive and the user deletes a resource
- **THEN** no `.cartapacio/trash/` entry is written, Undo before the toast closes restores exact bytes, and dismissing or expiring the toast discards the snapshot permanently

#### Scenario: Undo restores the exact resource
- **WHEN** the user activates `Undo` before the deletion toast closes
- **THEN** the file is restored at its original path with identical bytes

#### Scenario: Undo conflict does not overwrite
- **WHEN** the original path is occupied when the user activates `Undo`
- **THEN** an error is shown and the occupying file is left unchanged
