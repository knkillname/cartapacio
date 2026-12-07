# Tasks

## 1. Section previews

- [x] 1.1 Add `_OperationEngine.preview_section` and section-service previews; verify preview equals execute.
- [x] 1.2 Verify collision refusal and descendant H1 preservation.
- [x] 1.3 Add `tests/integration/test_section_preview.py`.

## 2. Section dialogs

- [x] 2.1 Add the shared rename/move dialog with header, name entry or destination picker, preview, impact, and error; verify both modes.
- [x] 2.2 Exclude the current parent and source/nested destinations; verify the picker contents.
- [x] 2.3 Add validation for invalid, unchanged, and colliding names; verify button sensitivity.

## 3. Execute and actions

- [x] 3.1 Execute section services, rescan, navigate to the new section, and show the summary toast; verify paths, links, and H1s.
- [x] 3.2 Wire `win.rename-section` and `win.move-section` as section-only actions; verify pages do not open dialogs.
- [x] 3.3 Verify Cancel leaves the vault unchanged.

## 4. Verification

- [x] 4.1 Add `tests/ui/test_section_dialogs.py`; verify dialogs, validation, rename, move, cancel, and section-only behavior.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
