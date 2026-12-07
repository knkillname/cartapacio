# Tasks

## 1. Window shell

- [x] 1.1 Replace the single view with `Adw.NavigationSplitView`, sidebar page, content page, and headers; verify wide layout exposes both panes.
- [x] 1.2 Add the sidebar toggle action and accessible button; verify it switches to the sidebar and back.
- [x] 1.3 Add the welcome, no-selection, section, and page stack states; verify each state is selectable and titled.

## 2. Vault loading and welcome action

- [x] 2.1 Pass `--vault` from the application and load a valid directory; verify the fixture vault shows no-selection and an invalid path keeps welcome.
- [x] 2.2 Add the Open Folder button and file dialog handler; verify the action exists and a selected directory loads.

## 3. Tests and integration

- [x] 3.1 Add `tests/ui/test_window_layout.py`; verify layout, placeholders, vault loading, toggle, and missing vault.
- [x] 3.2 Update existing UI tests for the no-selection state; verify the UI suite passes.
- [x] 3.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.4 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
