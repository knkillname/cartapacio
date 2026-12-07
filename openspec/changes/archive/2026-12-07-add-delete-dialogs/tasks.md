# Tasks

## 1. Trash and repository

- [x] 1.1 Add the lazy Gio `TrashService`; verify importing the repository does not load `gi`.
- [x] 1.2 Add `trash_page` and `trash_section` to the repository port and adapter; verify page+namespace and subtree moves.

## 2. Deletion services

- [x] 2.1 Add `DeletionSummary`, `DeletePage`, and `DeleteSection` with recursive page/asset/directory collection and link counting.
- [x] 2.2 Verify root, section, namespace, attachment, inbound-link, and missing-target cases.
- [x] 2.3 Add `tests/integration/test_delete.py` with a fake trash.

## 3. Confirmation and refresh

- [x] 3.1 Add the `Adw.AlertDialog` with consequences, Cancel default, and destructive Delete; verify both page and section dialogs.
- [x] 3.2 Execute deletion, rescan, invalidate search, navigate to the parent, and show the toast; verify tree and search updates.
- [x] 3.3 Wire `win.delete-page`/`win.delete-section` as type-specific actions; verify wrong selections are no-ops.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_delete_dialog.py`; verify dialog content, cancel, page/section deletion, trash contents, toast, and type-specific actions.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
