# Spec Delta

## ADDED Requirements

### Requirement: Responsive crash-recovery snapshots
Crash-recovery capture MUST avoid redundant full-body writes when the draft content hash/title is unchanged and MUST schedule serialization/write of large recovery snapshots without blocking typing or main-process interaction. Recovery snapshots MUST remain durable after the debounce window, persist only under the app state directory outside notebooks, and preserve restore/discard/clear-on-save semantics and exact title/body bytes.

#### Scenario: Unchanged draft skips redundant snapshot write
- **WHEN** the debounce fires after a title/body state already captured for the same page
- **THEN** no duplicate snapshot bytes are written and the existing valid snapshot remains recoverable

#### Scenario: Large draft capture does not stall editing
- **WHEN** the user edits a multi-megabyte note
- **THEN** snapshot serialization/write work runs outside the typing-critical path and the latest draft is persisted after the debounce interval

#### Scenario: Recovery fidelity and cleanup stay intact
- **WHEN** a crash occurs, the app restarts, or the user restores/discards or successfully saves the page
- **THEN** restored title/body bytes are exact, stale snapshots are removed, and no recovery file is written inside the notebook
