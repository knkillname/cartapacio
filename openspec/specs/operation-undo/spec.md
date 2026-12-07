# operation-undo Specification

## Purpose

Reverse the last rename, move, or delete while the completion toast is visible.

## Requirements

### Requirement: Session undo entry

The application SHALL retain the last successful rename, move, or delete as a
session-scoped undo entry and SHALL replace it when a new operation completes.

#### Scenario: Completing an operation

- **WHEN** a rename, move, or delete succeeds
- **THEN** an undo entry and Undo toast are available

### Requirement: Undo toast

The completion toast SHALL offer Undo. The entry SHALL become unavailable when
the toast is dismissed.

#### Scenario: Dismissing the toast

- **WHEN** the toast is dismissed
- **THEN** the undo entry is cleared and any deletion backup is cleaned up

### Requirement: Undo rename and move

Undo SHALL restore the previous paths, H1s, and links for page and section
renames and moves.

#### Scenario: Undoing a page rename

- **WHEN** Undo is chosen after renaming Home to Start
- **THEN** Home.md and its H1 return and links point at Home again

#### Scenario: Undoing a move

- **WHEN** Undo is chosen after moving a page or section
- **THEN** the original location is restored

### Requirement: Undo delete

Undo SHALL restore a deleted page and namespace or section subtree from a
session backup.

#### Scenario: Undoing a page delete

- **WHEN** Undo is chosen after deleting a page with a child
- **THEN** the page file and namespace, including the child, return

### Requirement: Failure feedback

A failed undo SHALL reveal the rollback banner and SHALL NOT report success.

#### Scenario: Failed restore

- **WHEN** the inverse operation raises an error
- **THEN** the banner reports that changes were rolled back
