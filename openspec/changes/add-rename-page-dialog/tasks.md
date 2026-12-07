# Tasks

## 1. Impact preview

- [x] 1.1 Add `_OperationEngine.preview_rename` and `RenamePage.preview` using the existing maps and rewriter in memory; verify preview equals execute.
- [x] 1.2 Verify preview collision refusal and unmanaged HTML counting.
- [x] 1.3 Add `tests/integration/test_rename_preview.py`.

## 2. Rename Page dialog

- [x] 2.1 Add the `Adw.Dialog` with prefilled selected name, path preview, impact summary, error label, Cancel, and Rename; verify the prefilled state.
- [x] 2.2 Add positive validation for invalid, unchanged, and colliding names; verify Rename sensitivity.
- [x] 2.3 Recompute the preview on each change; verify the summary updates.

## 3. Execute and actions

- [x] 3.1 Execute `RenamePage`, rescan, navigate to the new page, and show the summary toast; verify files, H1, and links.
- [x] 3.2 Wire `win.rename-page` as a page-only action; verify sections do not open the dialog.
- [x] 3.3 Verify Cancel leaves the vault unchanged.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_rename_page_dialog.py`; verify prefill, impact, validation, execution, cancel, and page-only behavior.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
