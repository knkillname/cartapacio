# notebook-trash Specification

## Purpose
Retains deleted pages and page resources per notebook through a notebook-scoped `trash` plugin in a reserved hidden Trash subtree so users can restore exact files or permanently remove them after the toast undo is gone, with optional age-based automatic expiration.

## Requirements

### Requirement: Persistent deletion trash storage
Deleting a page, page subtree, pending directory page, or page resource MUST persist an exact snapshot outside the notebook under the user data directory before removing it from the notebook, and MUST leave the original untouched if trash persistence fails.

#### Scenario: Deleting a page bundle writes a restorable trash entry
- **WHEN** the user deletes a page with a content file, subpages, and assets
- **THEN** a trash entry stores the exact content file and complete bundle bytes before the notebook path is removed

#### Scenario: Deleting a pending page stores its directory
- **WHEN** the user deletes a pending directory page
- **THEN** its directory tree is stored in trash without creating a `.md` content file

#### Scenario: Deleting a resource stores exact bytes
- **WHEN** the user deletes a resource from the Resource Explorer
- **THEN** its exact bytes and bundle-relative path are stored in trash before removal

#### Scenario: Trash failure aborts deletion safely
- **WHEN** the trash directory cannot be created or written
- **THEN** the page or resource remains unchanged in the notebook and the user sees an error toast

### Requirement: Toast undo consistency with persistent trash
The existing `Page deleted` and `Resource deleted` toast Undo actions MUST continue to restore exact bytes immediately while the toast is visible, and a successful toast restore MUST remove the corresponding trash entry so later trash actions cannot duplicate or overwrite it.

#### Scenario: Toast undo restores and consumes the trash entry
- **WHEN** the user activates Undo on a deletion toast before it closes
- **THEN** the original page or resource is restored unchanged and its trash entry is removed

#### Scenario: Trash survives toast dismissal and restart
- **WHEN** the deletion toast closes without Undo or the application restarts
- **THEN** the trash entry is still listed and restorable from the Trash dialog

### Requirement: Trash dialog listing and accessibility
The main menu MUST expose a `Trash` action that deliberately opens a parented modal dialog listing retained entries newest first with kind, display title or resource path, source notebook, relative path, and deletion time; the dialog MUST have a close/cancel action with `Esc` support, initial focus on the first expected control, an empty state, and keyboard, large-text, high-contrast, and translated accessibility support, and MUST NOT open automatically.

#### Scenario: Main menu opens Trash
- **WHEN** the user activates the `Trash` action in the main menu
- **THEN** a modal Trash dialog lists all retained deleted pages and resources ordered by deletion time

#### Scenario: Empty trash shows guidance
- **WHEN** the Trash dialog opens with no retained entries
- **THEN** it shows an accessible empty state and no restore or delete controls for nonexistent entries

#### Scenario: Trash is accessible and localized
- **WHEN** the Trash dialog is operated by keyboard or screen reader in any shipped locale
- **THEN** headings, rows, timestamps, actions, and confirmation prompts use complete translated labels, accessible names, and logical focus order

### Requirement: Trash restore and permanent deletion
Trash entries MUST support restoring exact original bytes and paths without overwriting any existing file or path collision, and MUST support permanent deletion and emptying trash only after explicit confirmation; failures MUST leave the entry and any existing target unchanged.

#### Scenario: Restore exact page or resource bytes
- **WHEN** the user restores a trash entry whose original paths are free
- **THEN** the content file, bundle directories, subpages, assets, or resource are recreated with their exact original bytes and the entry is removed from trash

#### Scenario: Restore collision is rejected
- **WHEN** the original path or a descendant is occupied at restore time
- **THEN** restoration fails with a clear message, leaves the occupying path untouched, and keeps the trash entry available

#### Scenario: Permanent deletion requires HIG confirmation
- **WHEN** the user chooses to permanently delete one entry or empty trash
- **THEN** a parented modal two-button confirmation alert appears with `Cancel` first and initially focused, `Esc` cancelling, and a destructive-styled specific verb such as `Delete Permanently` or `Empty Trash` that is not bound to `Return`, and nothing is permanently removed until the user confirms

#### Scenario: Permanent deletion is limited to trash
- **WHEN** the user permanently deletes a trash entry
- **THEN** only the stored trash copy is removed and no file outside the trash directory is affected
