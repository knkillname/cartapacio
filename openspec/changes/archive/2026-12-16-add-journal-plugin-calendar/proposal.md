# Proposal

## Why

The journal is currently unconditional shell behavior, so users cannot disable it from Preferences or override it per notebook like other optional workflows. Its only navigation surface is a date dialog and normal pages nested in the notebook tree; an at-a-glance monthly calendar in the sidebar would make it easier to see which days have entries and open or create a day's entry directly.

## What Changes

- Register a built-in `journal` shell plugin, enabled by default, so journal menu actions, `Ctrl+J`, and the journal sidebar view follow the standard plugin preference and notebook override behavior.
- Add a journal view to the sidebar as an alternative to the page tree, reachable through a sidebar header toggle while the journal plugin is active and a notebook is open.
- Show a month calendar in the journal sidebar view with previous/next month navigation, marking each day according to whether its canonical journal entry exists.
- Selecting a calendar day opens the existing entry unchanged in Read view or creates the missing entry in Edit view using the existing journal path, title, front matter, and page-template rules; refresh the day marks after creation or notebook reloads.
- Keep journal note rules, existing journal pages, and the `[journal] folder` setting working independently of the plugin; disabling the plugin hides its entry points and leaves the sidebar page tree and note bytes unchanged.
- Update tests, specs, and documentation for the plugin-gated journal surface and sidebar calendar view.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `journal`: Journal actions and journal viewing are provided by the `journal` shell plugin, and the plugin adds an accessible sidebar calendar view marking days that have entries and opening or creating entries for selected days.
- `shell-plugins`: Register the built-in `journal` plugin with default-enabled state, generated preference and notebook override behavior, and immediate activation/deactivation rules for its menu items, shortcut, and sidebar view.
- `notebook-interface`: Journal menu items are shown only while the journal plugin is active, and the sidebar navigation area can switch between the page tree and the journal calendar view.

## Impact

- Adds a UI-independent journal plugin module under `src/plugins/journal/` and GTK integration under `src/app/plugins/journal/`, registered in the compile-time plugin registry.
- Extends journal core helpers to detect days with canonical entries and reuses existing open-or-create journal behavior for calendar day selection.
- Updates the sidebar header, sidebar content stack, primary menu construction, shell plugin activation handling, and related unit tests in `src/app/`.
- Keeps `src/notebook/journal.rs` storage rules, existing journal notes, and notebook configuration unchanged; updates user guide and development documentation.
