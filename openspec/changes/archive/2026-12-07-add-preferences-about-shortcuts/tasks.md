# Tasks

## 1. Preferences

- [x] 1.1 Add the Preferences action and `Adw.PreferencesDialog`; verify it opens with Appearance and Wiki groups.
- [x] 1.2 Add the appearance combo, apply the style scheme, and persist the choice; verify Dark applies and survives reopening.
- [x] 1.3 Add the Wiki Folder row, Change Folder action, invalid-file count, and Review alert; verify the path, count, and action.
- [x] 1.4 Bind `Ctrl+,`; verify the accelerator.

## 2. About and shortcuts

- [x] 2.1 Add the About action and `Adw.AboutDialog`; verify name, version, license, developer, website, and issue tracker.
- [x] 2.2 Add the Keyboard Shortcuts action and `Adw.ShortcutsDialog`; verify categorized items and accelerators.
- [x] 2.3 Bind `Ctrl+?`; verify the accelerator.

## 3. Verification

- [x] 3.1 Add `tests/ui/test_preferences.py`; verify opening, appearance persistence, Wiki path, invalid files, and accelerator.
- [x] 3.2 Add `tests/ui/test_about.py`; verify About metadata, shortcut contents, Help action, and accelerator.
- [x] 3.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.4 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
