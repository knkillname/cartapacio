# Spec Delta

## MODIFIED Requirements

### Requirement: Debounced external file watching and reconcile
The desktop host MUST provide a debounced recursive file watcher port that batches external filesystem changes, suppresses echoes from the application's own atomic writes, and coalesces a full reconcile scan when events overflow, watcher errors occur, or events are unavailable. Watcher notifications MUST NOT open unsolicited dialogs or overwrite dirty editor content; conflict resolution remains tied to explicit save.

#### Scenario: External edit refreshes notebook state
- **WHEN** Git, Syncthing, or another editor creates, changes, renames, or deletes files in the open notebook
- **THEN** the watcher triggers a debounced reconcile that updates the page tree, search/tasks index, and clean open page without stealing focus

#### Scenario: Dirty editor is preserved on external change
- **WHEN** an externally edited open page has unsaved local changes
- **THEN** local editor content remains intact without a popup, and an explicit save later presents the conflict choices

#### Scenario: Watcher overflow recovers
- **WHEN** the watcher reports an overflow or error or cannot deliver reliable events
- **THEN** the host schedules a coalesced full reconcile scan and applies the latest generation only
