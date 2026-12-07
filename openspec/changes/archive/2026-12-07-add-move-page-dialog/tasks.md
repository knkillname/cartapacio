# Tasks

## 1. Impact preview

- [x] 1.1 Add `_OperationEngine.preview_move_page` and `MovePage.preview` using the existing maps and rewriter in memory; verify preview equals execute.
- [x] 1.2 Verify collision refusal and unmanaged HTML counting.
- [x] 1.3 Add `tests/integration/test_move_preview.py`.

## 2. Move Page dialog

- [x] 2.1 Add the `Adw.Dialog` with a destination picker, path preview, impact summary, error label, Cancel, and Move; verify the dialog opens.
- [x] 2.2 Exclude the current parent and source/nested destinations; verify the picker contents.
- [x] 2.3 Recompute the preview on selection; verify the summary and Move sensitivity.

## 3. Execute and actions

- [x] 3.1 Execute `MovePage`, rescan, navigate to the moved page, and show the summary toast; verify files, H1s, and links.
- [x] 3.2 Wire `win.move-page` as a page-only action; verify sections do not open the dialog.
- [x] 3.3 Verify Cancel leaves the vault unchanged.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_move_page_dialog.py`; verify picker contents, impact, movement, links, cancel, and page-only behavior.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
