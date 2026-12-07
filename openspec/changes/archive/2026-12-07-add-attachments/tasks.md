# Tasks

## 1. Repository and service

- [x] 1.1 Add collision-safe attachment destinations with numeric suffixes and unsafe-name rejection.
- [x] 1.2 Add atomic attachment copying with lazy namespace creation and progress callbacks.
- [x] 1.3 Add the `AddAttachment` service and `Attachment` value object with relative Markdown targets and image detection.
- [x] 1.4 Add `tests/integration/test_attachments.py` for destinations, copies, progress, collisions, and refusals.

## 2. Editor and actions

- [x] 2.1 Add Markdown link insertion at the cursor, using the selection as label when present.
- [x] 2.2 Replace the `add-attachment` placeholder with a real action and file dialog.
- [x] 2.3 Insert the link, persist it, rescan the vault, and show the "Attachment Added" toast.

## 3. Drops, progress, and preview

- [x] 3.1 Add file drop targets to the page stack, editor, and preview.
- [x] 3.2 Copy large files on a worker thread while a progress bar reports bytes.
- [x] 3.3 Render image attachments and open non-page internal files with the default application.
- [x] 3.4 Add `tests/ui/test_attachments.py` for dialog-path copies, duplicates, drops, progress, preview images, and opening.

## 4. Verification

- [x] 4.1 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.2 Run `hatch test --cover` and verify the suite passes and the 90% coverage gate is met (552 passed, 90%).

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
