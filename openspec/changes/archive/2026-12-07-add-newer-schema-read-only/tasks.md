# Tasks

## 1. Read-only state

- [x] 1.1 Detect unsupported page schemas through `Page.is_supported`.
- [x] 1.2 Add the newer-schema banner and details dialog.
- [x] 1.3 Disable editing and the page menu for unsupported pages.

## 2. Mutation guards

- [x] 2.1 Block save and keep-mine writes.
- [x] 2.2 Block rename, move, delete, child creation, and attachments.
- [x] 2.3 Restore controls for supported pages.

## 3. Tests and verification

- [x] 3.1 Add `tests/integration/test_schema_versions.py`.
- [x] 3.2 Add `tests/ui/test_newer_schema.py`.
- [x] 3.3 Run `hatch check` and the full suite (578 passed).

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
