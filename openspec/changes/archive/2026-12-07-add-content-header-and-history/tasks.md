# Tasks

## 1. Header controls

- [x] 1.1 Add sidebar, back, forward, edit, search, and menu controls with tooltips and accessible labels; verify each control exists and the edit control is a `Gtk.ToggleButton`.
- [x] 1.2 Add the page menu with New Page and Go to Parent; verify both actions exist.
- [x] 1.3 Register `Alt+Left`, `Alt+Right`, `Alt+Up`, and `F9`; verify the accelerators.

## 2. History and navigation

- [x] 2.1 Add the history stack, back/forward rendering, truncation, and disabled ends; verify walking and truncation.
- [x] 2.2 Route sidebar and section-row selection through one navigation method; verify titles and breadcrumbs update.
- [x] 2.3 Add parent navigation and the root no-op; verify `Alt+Up` returns to the parent and is undoable with Back.
- [x] 2.4 Disable sidebar autoselect so a loaded vault starts unselected without a history entry; verify no-selection keeps history disabled.

## 3. Verification

- [x] 3.1 Add `tests/ui/test_content_header.py`; verify header controls, history, parent navigation, shortcuts, and launch state.
- [x] 3.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
