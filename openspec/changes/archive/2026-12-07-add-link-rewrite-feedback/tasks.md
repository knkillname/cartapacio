# Tasks

## 1. Engine and services

- [x] 1.1 Add `unmanaged_details` to `OperationSummary` and collect raw HTML links in previews and rewrites.
- [x] 1.2 Add optional progress callbacks to the operation engine and report `(done, total)` per page.
- [x] 1.3 Expose progress on `RenamePage`, `MovePage`, `RenameSection`, and `MoveSection`.
- [x] 1.4 Add `tests/integration/test_large_move.py` for progress and unmanaged details.

## 2. Window feedback

- [x] 2.1 Run confirmed rewrites on a worker thread and flush autosave first.
- [x] 2.2 Add a delayed thin progress bar and busy-state gating.
- [x] 2.3 Show completion counts, failure rollback banner, and unmanaged-link dialog.
- [x] 2.4 Add `tests/ui/test_link_rewrite_feedback.py` for fast/slow rewrites, busy state, failure, and reporting.

## 3. Verification

- [x] 3.1 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.2 Run `hatch test --cover` and verify the suite passes and the coverage gate is met.

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
