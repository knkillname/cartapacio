# Tasks

## 1. Menu models

- [x] 1.1 Add the primary menu with Preferences, Keyboard Shortcuts, Help, and About Cartapacio; verify the labels and the absence of Close/Quit.
- [x] 1.2 Expand the page menu with New Child Page, Rename, Move, Add Attachment, Copy Link, and Delete; verify the labels and grouping.
- [x] 1.3 Add the section menu with New Page, Rename Section, Move Section, and Delete Section; verify the labels.

## 2. Menu placement

- [x] 2.1 Add the primary menu button to the sidebar header with an accessible "Main Menu" name; verify it is outside the content header.
- [x] 2.2 Keep the page menu button in the content header with an accessible "Page menu" name; verify its placement.

## 3. Context menus

- [x] 3.1 Add sidebar context clicks and keyboard activation; verify page and section rows open the matching menu.
- [x] 3.2 Add section overview context clicks and keyboard activation; verify page and section rows open the matching menu.
- [x] 3.3 Attach popovers only while showing and close them before row replacement or window close; verify no hangs or GTK child-removal loops.

## 4. Actions and accessibility

- [x] 4.1 Register placeholder actions for every menu item; verify they resolve through the window action map.
- [x] 4.2 Verify menu item counts, grouping, header capitalization, and accessible names.

## 5. Verification

- [x] 5.1 Add `tests/ui/test_menus.py`; verify primary, page, and context menus plus keyboard entry points.
- [x] 5.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 5.3 Run `hatch test --cover` and verify the suite passes and the coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
