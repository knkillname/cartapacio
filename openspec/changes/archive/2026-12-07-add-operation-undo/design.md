# Design

## Context

See `proposal.md`. Rename/move services are transactional and can be run in the
opposite direction. Delete moves content to the platform trash, which has no
portable restore API, so a session backup is required for honest undo.

## Decisions

### 1. One session undo entry

`UndoEntry` stores a message, the target key to reopen, an inverse operation, and
an optional cleanup. Only the latest operation is undoable; a new completion
toast replaces the entry. This matches the single visible toast and avoids a
fake multi-step history.

### 2. Undo toasts

`_show_undo_toast` creates an `Adw.Toast` with `button_label="Undo"`. Its
button-clicked callback runs the inverse through the same worker/busy/progress
path as a normal rewrite. A dismissed toast clears the entry and cleans up any
backup.

### 3. Inverse operations

Renames run the service from the new slug back to the old name. Moves run from
the new slug back to the old parent. Section operations do the same with
`RenameSection`/`MoveSection`. The target key reopens the restored content after
the rescan.

### 4. Deletion backups

`DeletionBackup` copies the page file plus namespace, or the whole section tree,
into a temporary backup root before `TrashService` runs. Undo copies the backup
back into the vault. The backup is removed on restore or dismissal. If platform
trash cannot be reversed, this session backup is the documented recovery path.

### 5. Failure feedback

An inverse operation uses the normal worker failure path, so a failed undo
reveals the rollback banner and leaves the backup available for inspection.

## Risks / Trade-offs

- **Duplicate storage during the toast lifetime** → Deletion backups are
  temporary and removed on undo/dismissal.
- **Only the latest operation is undoable** → Honest, toast-scoped undo rather
  than an invisible unlimited history.
- **Undo itself rewrites links** → Reuses the same tested transaction engine.
