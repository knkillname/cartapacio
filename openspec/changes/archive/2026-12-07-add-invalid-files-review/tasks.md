# Tasks

## 1. Report state

- [x] 1.1 Collect ignored paths and collisions into readable invalid entries.
- [x] 1.2 Add the count banner and hide it when empty.
- [x] 1.3 Reuse the entries for the Preferences invalid count.

## 2. Review and refresh

- [x] 2.1 Add the review dialog with path/reason pairs.
- [x] 2.2 Add Copy Paths with clipboard feedback.
- [x] 2.3 Refresh when an invalid file changes externally.

## 3. Tests and verification

- [x] 3.1 Add `tests/integration/test_invalid_files.py`.
- [x] 3.2 Add `tests/ui/test_invalid_files.py`.
- [x] 3.3 Run `hatch check` and the full suite (571 passed).

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
