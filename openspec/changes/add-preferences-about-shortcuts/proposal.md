# Proposal

## Why

The primary menu's Preferences, Keyboard Shortcuts, and About entries are
placeholders. The application needs the standard destination dialogs, immediate
appearance changes, accurate identity metadata, and a shortcut reference that
matches the real accelerators.

## What Changes

- Add an `Adw.PreferencesDialog` with an appearance choice (Follow System,
  Light, Dark) and Wiki Folder information.
- Show the current Wiki Folder path, a Change Folder action, and an
  invalid-file count with a review dialog.
- Apply appearance changes immediately and persist them in GSettings.
- Add an `Adw.AboutDialog` with name, icon, version, developers, license,
  website, and issue tracker.
- Add an `Adw.ShortcutsDialog` with categorized shortcuts that mirror the
  registered accelerators.
- Wire `Ctrl+,` to Preferences and `Ctrl+?` to Keyboard Shortcuts.
- Present all three as modal dialogs parented to the primary window.

## Capabilities

### New Capabilities

- `preferences`: preferences, about, and keyboard-shortcut dialogs plus their
  actions and accelerators.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` gains dialog builders, handlers, stored invalid-file
  information, and dialog state.
- Primary-menu actions stop being placeholders for Preferences, Shortcuts, and
  About.
- New UI tests for preferences, About, and shortcuts.
