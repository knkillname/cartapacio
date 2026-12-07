# Proposal

## Why

Rename, move, and delete are reversible user mistakes. A transient Undo on the
completion toast is safer and less interruptive than a confirmation dialog for
everything except destructive deletion.

## What Changes

- Journal the last successful rename, move, or delete for the session.
- Show "Undo" on the completion toast.
- Reverse page and section renames/moves with the existing transactional
  services, restoring paths, H1s, and links.
- Back up deleted pages/sections before trashing and restore them on Undo.
- Drop the undo entry and backup when the toast is dismissed.
- Report undo failures through the rollback banner.
- Add integration and UI tests.

## Capabilities

### New Capabilities

- `operation-undo`: session-scoped undo entries, undo toasts, inverse
  operations, deletion backups, and failure feedback.

### Modified Capabilities

None.

## Impact

- New `DeletionBackup` service.
- `CartapacioWindow` tracks the current undo entry/toast and shows it instead of
  the generic completion toast.
- Delete now creates a backup before trashing.
