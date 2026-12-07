# Tasks

## 1. Save feedback

- [x] 1.1 Add the Retry save banner and "Could Not Save Page" title.
- [x] 1.2 Classify invalid, permission, disk-full, and transient errors.
- [x] 1.3 Add the details dialog and retained-buffer guidance.

## 2. Recovery

- [x] 2.1 Add manual Retry and transient auto-retry with a three-attempt cap.
- [x] 2.2 Hide the banner after a successful save.
- [x] 2.3 Add close safety that holds the window on failed flush.

## 3. Tests and verification

- [x] 3.1 Add `tests/ui/test_save_failure.py`.
- [x] 3.2 Add `tests/integration/test_atomic_write_failure.py`.
- [x] 3.3 Run `hatch check` and the full suite (582 passed).

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
