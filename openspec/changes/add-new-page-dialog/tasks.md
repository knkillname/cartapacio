# Tasks

## 1. Creation service

- [x] 1.1 Add `PageRepository.create_page` and the filesystem implementation; verify lazy namespace creation and atomic writes.
- [x] 1.2 Add `CreatePage` with parent validation, case-insensitive collision refusal, and `Page.create`; verify root, section, namespace, duplicate, case-only, directory, and missing-parent cases.

## 2. New Page dialog

- [x] 2.1 Add the `Adw.Dialog` with name entry, location picker, path preview, error label, Cancel, and Create; verify the dialog opens and focuses the entry.
- [x] 2.2 Add positive validation and collision detection; verify Create is insensitive for invalid and duplicate names.
- [x] 2.3 Preselect the current section or page namespace; verify both locations.
- [x] 2.4 On create, rescan, open the page in Edit, and show the "Page Created" toast; verify Cancel leaves no file.

## 3. Actions

- [x] 3.1 Wire `win.new-page` and `win.new-child-page`; verify both open the dialog with the right location.
- [x] 3.2 Bind `Ctrl+N`; verify the accelerator.

## 4. Verification

- [x] 4.1 Add `tests/integration/test_create_page.py`; verify valid creation, lazy namespaces, and refusals.
- [x] 4.2 Add `tests/ui/test_new_page_dialog.py`; verify dialog validation, creation, Edit mode, toast, cancel, and preselection.
- [x] 4.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.4 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
