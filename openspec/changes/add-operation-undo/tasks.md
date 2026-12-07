# Tasks

## 1. Undo journal

- [x] 1.1 Add `UndoEntry` and the pending/last undo state.
- [x] 1.2 Add the Undo toast with button and dismissal handlers.
- [x] 1.3 Run inverse operations through the worker/busy path.

## 2. Inverse operations

- [x] 2.1 Add inverse entries for page and section rename/move.
- [x] 2.2 Add `DeletionBackup` and back up pages/sections before trashing.
- [x] 2.3 Restore deleted content on Undo and clean up on dismissal.

## 3. Tests and verification

- [x] 3.1 Add `tests/integration/test_operation_undo.py`.
- [x] 3.2 Add `tests/ui/test_operation_undo.py`.
- [x] 3.3 Run `hatch check` and the full suite (591 passed).

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
