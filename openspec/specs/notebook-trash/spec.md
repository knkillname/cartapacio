# notebook-trash Specification

## Purpose
Retains deleted pages and page resources per notebook through a notebook-scoped `trash` plugin in a reserved hidden Trash subtree so users can restore exact files or permanently remove them after the toast undo is gone, with optional age-based automatic expiration.

## Requirements

### Requirement: Persistent deletion trash storage
While the notebook's `trash` plugin is active, deleting a page, page subtree, pending directory page, or page resource MUST persist an exact snapshot under the reserved hidden `.cartapacio/trash/entries/<id>/` subtree before removing it from the notebook, and MUST leave the original untouched if persistence fails.

#### Scenario: Deleting a page bundle writes a restorable trash entry
- **WHEN** the active `trash` plugin is enabled and the user deletes a page with a content file, subpages, and assets
- **THEN** a trash entry stores the exact content file and complete bundle bytes under the notebook's hidden `.cartapacio/trash/entries/<id>/` subtree before the notebook path is removed, without writing to app-wide Trash storage

#### Scenario: Deleting a pending page stores its directory
- **WHEN** the active `trash` plugin is enabled and the user deletes a pending directory page
- **THEN** its directory tree is stored in the notebook's internal Trash without creating a `.md` content file

#### Scenario: Deleting a resource stores exact bytes
- **WHEN** the active `trash` plugin is enabled and the user deletes a resource from the Resource Explorer
- **THEN** its exact bytes and bundle-relative path are stored in the notebook's internal Trash before removal

#### Scenario: Trash failure aborts deletion safely
- **WHEN** the active `trash` plugin is enabled and the notebook Trash directory cannot be created or written
- **THEN** the page or resource remains unchanged in the notebook and the user sees an error toast

### Requirement: Toast undo consistency with persistent trash
The `Page deleted` and `Resource deleted` toast Undo actions MUST restore exact bytes immediately while the toast is visible, and when the deletion persisted a Trash entry a successful Undo MUST remove that entry so later actions cannot duplicate or overwrite it.

#### Scenario: Toast undo restores and consumes the trash entry
- **WHEN** the active `trash` plugin persisted a deletion entry and the user activates Undo before the deletion toast closes
- **THEN** the original page or resource is restored unchanged and its persistent trash entry is removed

#### Scenario: Trash survives toast dismissal and restart
- **WHEN** the active `trash` plugin persisted a deletion entry and the deletion toast closes without Undo or the application restarts
- **THEN** the trash entry is still listed and restorable from the Trash dialog

### Requirement: Trash dialog listing and accessibility
While the active notebook has the `trash` plugin active, the primary menu MUST expose a `Trash` action that opens a parented modal dialog listing that notebook's entries newest first with kind, title or resource path, relative path, and deletion time; the dialog MUST support `Esc`/close, initial focus, an empty state, and keyboard, large-text, high-contrast, and localized accessibility, and MUST NOT open automatically.

#### Scenario: Main menu opens Trash
- **WHEN** a notebook is open with the `trash` plugin active and the user activates the `Trash` action
- **THEN** a modal Trash dialog lists that notebook's retained deleted pages and resources ordered by deletion time

#### Scenario: Each notebook lists only its own Trash
- **WHEN** the user deletes a page in one notebook, opens another notebook with the `trash` plugin active, and opens Trash
- **THEN** the dialog shows only entries stored in the second notebook and the first notebook's entry remains in that first notebook

#### Scenario: Empty trash shows guidance
- **WHEN** the Trash dialog opens for a notebook with no retained entries
- **THEN** it shows an accessible empty state and no restore or delete controls for nonexistent entries

#### Scenario: Trash is accessible and localized
- **WHEN** the Trash dialog is operated by keyboard or screen reader in any shipped locale
- **THEN** headings, rows, timestamps, actions, and confirmation prompts use complete translated labels, accessible names, and logical focus order

### Requirement: Trash restore and permanent deletion
While the `trash` plugin is active, Trash entries MUST support restoring exact original bytes and paths into the active notebook workspace without overwriting any existing file or path collision, and MUST support permanent deletion and emptying only for the active notebook's Trash after explicit confirmation; failures MUST leave the entry and any existing target unchanged.

#### Scenario: Restore exact page or resource bytes
- **WHEN** the user restores a trash entry whose original paths are free
- **THEN** the content file, bundle directories, subpages, assets, or resource are recreated in the active notebook with their exact original bytes and the entry is removed from that notebook's Trash

#### Scenario: Restore collision is rejected
- **WHEN** the original path or a descendant is occupied at restore time
- **THEN** restoration fails with a clear message, leaves the occupying path untouched, and keeps the trash entry available

#### Scenario: Permanent deletion requires HIG confirmation
- **WHEN** the user chooses to permanently delete one entry or empty trash
- **THEN** a parented modal two-button confirmation alert appears with `Cancel` first and initially focused, `Esc` cancelling, and a destructive-styled specific verb such as `Delete Permanently` or `Empty Trash` that is not bound to `Return`, and nothing is permanently removed until the user confirms

#### Scenario: Permanent deletion is limited to trash
- **WHEN** the user permanently deletes a trash entry or empties Trash
- **THEN** only stored Trash copies inside the active notebook's reserved `.cartapacio/trash` subtree are removed and no page, resource, or other file outside that subtree is affected

### Requirement: Reserved Trash subtree isolation
The notebook Trash MUST live only under the hidden reserved `.cartapacio/trash/` namespace and MUST NOT be discoverable as pages or resources or be addressable through normal notebook-relative user paths.

#### Scenario: Scanner ignores the reserved Trash subtree
- **WHEN** a notebook contains Trash entries with `.md` payloads under `.cartapacio/trash/`
- **THEN** notebook scanning, sidebar, search, tasks, link resolution, and resource listings exclude those entries

#### Scenario: User paths cannot address reserved Trash files
- **WHEN** a page, resource, configuration, or link operation names a path inside `.cartapacio/`
- **THEN** the operation rejects the path as hidden without reading or modifying the Trash subtree

### Requirement: Legacy app-data trash migration
When a folder notebook opens with the `trash` plugin active, matching legacy app-data Trash entries MUST be migrated into its reserved Trash subtree before Trash actions run, writing the notebook copy before removing the legacy entry; inactive plugins defer migration and orphan entries stay untouched in app data.

#### Scenario: Matching legacy entry migrates on open
- **WHEN** app-data Trash contains an entry matching the folder notebook root of a notebook opening with the `trash` plugin active
- **THEN** the entry is copied into `.cartapacio/trash/entries/` with identical metadata and payload bytes before the legacy copy is removed, and it remains restorable from that notebook

#### Scenario: Inactive plugin defers migration
- **WHEN** a folder notebook with the `trash` plugin disabled opens while matching legacy app-data entries exist
- **THEN** no `.cartapacio/trash/` entries are written, the legacy entries remain in app data, and migration is retried only when the plugin becomes active on a later open

#### Scenario: Orphan legacy entries remain in app data
- **WHEN** app-data Trash contains entries for notebook folders that no longer exist
- **THEN** opening another notebook leaves those legacy entries in app data without deleting or listing them in the opened notebook

#### Scenario: Migration failure preserves recovery data
- **WHEN** writing a legacy entry into the notebook Trash fails
- **THEN** the legacy app-data entry remains intact, opening the notebook still succeeds, and the failure is reported without deleting recovery data

#### Scenario: Repeated opens do not duplicate entries
- **WHEN** a migrated notebook is opened again with the plugin active
- **THEN** its Trash entries remain listed once and no further legacy copy is recreated

### Requirement: Automatic Trash retention
When the `trash` plugin is active and `[trash] retention` is one of `1h`, `1d`, `3d`, `7d`, `14d`, or `30d`, the host MUST permanently delete entries older than that period on notebook open and at most once every 30 minutes while open; absent retention or an inactive plugin MUST skip automatic expiration, routine expiration MUST be silent, and failures MUST be non-fatal.

#### Scenario: Expired entries are removed on notebook open
- **WHEN** a notebook with retention set to `1h` opens while its Trash contains entries deleted 61 minutes ago and 10 minutes ago
- **THEN** the 61-minute-old entry is permanently removed, the 10-minute-old entry remains restorable, and other notebook files are unchanged

#### Scenario: Each allowed period maps to its age threshold
- **WHEN** retention is set to `3d`, `7d`, `14d`, or `30d` and Trash contains entries just older and younger than that threshold
- **THEN** only entries older than the selected duration are removed

#### Scenario: Checks run at most every 30 minutes while open
- **WHEN** a notebook stays open and an entry crosses the configured threshold between scheduled checks
- **THEN** the next check no sooner than 30 minutes after the previous one removes the expired entry, and checks with nothing expired perform no archive rewrite or file mutation

#### Scenario: Absent retention or inactive plugin preserves entries
- **WHEN** the `trash` plugin is active with no `[trash] retention` value, or the plugin is inactive
- **THEN** opening and using the notebook removes no Trash entries automatically

#### Scenario: Routine expiration is silent
- **WHEN** automatic expiration successfully removes one or more expired entries
- **THEN** no toast, banner, or system notification is shown for the routine cleanup

#### Scenario: Retention failure is non-fatal
- **WHEN** automatic Trash expiration cannot remove an expired entry
- **THEN** the entry remains intact, the notebook stays usable, and a concise non-fatal toast notice is shown

#### Scenario: Manual Trash remains available when retention is off
- **WHEN** the `trash` plugin is active and `[trash] retention` is absent
- **THEN** users can still list, restore, permanently delete, and empty the active notebook's Trash manually

### Requirement: In-memory deletion undo when Trash plugin is inactive
When the active notebook has the `trash` plugin inactive, deleting a page or resource MUST NOT write persistent Trash entries; it MUST remove the files and offer Undo only from an in-memory snapshot while the toast remains visible, discarding the snapshot permanently when the toast closes or is dismissed.

#### Scenario: Page deletion skips persistent Trash
- **WHEN** the `trash` plugin is inactive and the user deletes a page with content and assets
- **THEN** the page files are removed, no entry is written under `.cartapacio/trash/`, and a `Page deleted` toast with Undo appears

#### Scenario: Undo restores from the in-memory snapshot
- **WHEN** the `trash` plugin is inactive and the user activates Undo before the deletion toast closes
- **THEN** the complete page subtree with exact bytes is restored at its original path and no Trash entry is created

#### Scenario: Closing the toast discards the snapshot
- **WHEN** the `trash` plugin is inactive and the deletion toast expires or is dismissed without Undo
- **THEN** the in-memory snapshot is discarded, the page is permanently unrecoverable, and no Trash dialog entry exists

#### Scenario: Resource deletion skips persistent Trash
- **WHEN** the `trash` plugin is inactive and the user deletes a resource
- **THEN** the resource is removed without creating a persistent Trash entry and `Resource deleted` Undo restores exact bytes only while its toast remains visible
