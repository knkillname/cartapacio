# Design

## Context

See `proposal.md`. Change 22 registered placeholder actions for Preferences,
Keyboard Shortcuts, and About. Settings already store `appearance`, and the
scanner already reports ignored files and collisions.

## Goals / Non-Goals

- **Goals:** modal Preferences, About, and Shortcuts dialogs; immediate
  appearance persistence; current Wiki Folder and invalid-file reporting;
  accurate metadata; accelerators.
- **Non-Goals:** spell check, line numbers, a full invalid-file browser, or
  preferences for the editor.

## Decisions

### 1. Libadwaita dialogs instead of windows

`Adw.PreferencesDialog`, `Adw.AboutDialog`, and `Adw.ShortcutsDialog` are
presented with the primary window as their parent via `present(self)`. They are
modal and avoid stacking independent secondary windows.

### 2. Preferences built on demand

`_on_preferences` builds a fresh `Adw.PreferencesDialog` each time so the Wiki
Folder path and invalid-file count reflect the current vault. The appearance
combo maps indices to `Appearance` values and calls
`Adw.StyleManager.set_color_scheme` while storing the choice in settings.

The Wiki group shows the resolved vault path, a Change Folder button bound to
`win.open-folder`, and an invalid-files row. Review opens an `Adw.AlertDialog`
listing ignored paths and collision groups.

### 3. About metadata

A cached `Adw.AboutDialog` reports `APPLICATION_ID`, `__version__`, the
developer, MIT license, and the project website and issue tracker.

### 4. Shortcuts mirror accelerators

`_build_shortcuts_dialog` creates `Adw.ShortcutsSection` groups for General,
Navigation, Editing, and Search. Each `Adw.ShortcutsItem` carries the same
accelerator string registered in `_install_actions`, so the dialog stays honest
as long as both are updated together.

### 5. Actions and accelerators

The placeholder loop no longer covers Preferences, Shortcuts, or About. They get
dedicated handlers, and the application registers `Ctrl+,` and `Ctrl+?`.

## Risks / Trade-offs

- **Duplicated accelerator strings** → The shortcuts dialog and action
  registration must stay in sync; a later refactor can derive both from one
  table.
- **Preferences rebuilt on each open** → Simple correctness for vault changes;
  the dialog is small.
- **AlertDialog list truncates at 20** → Keeps the review readable; a dedicated
  browser can replace it later.
- **Settings and style manager can diverge** → The combo applies both in one
  handler.

## Migration Plan

No data migration. Existing `appearance` values are reused.
