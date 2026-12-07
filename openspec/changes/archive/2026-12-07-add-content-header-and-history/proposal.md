# Proposal

## Why

The content header is the navigation and action hub of the reader. Without
history controls, a mode switch, search access, and a page menu, every
navigation is a dead end and the header does not meet the HIG browsing pattern.

## What Changes

- Add back and forward buttons with a bounded history stack.
- Bind `Alt+Left`, `Alt+Right`, and `Alt+Up`.
- Show the selected page or section name as the header title and its path as
  the subtitle.
- Add an edit/preview `Gtk.ToggleButton` placeholder.
- Add a search button and a page menu button with placeholder actions.
- Keep history and title in sync with sidebar and section-row navigation.
- Disable back and forward at the ends of history.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: add the content header controls, navigation history, breadcrumb
  title/subtitle, shortcut bindings, and history-aware disabled states.

## Impact

- `CartapacioWindow` gains header controls and history state.
- Sidebar and section-row selection now route through one navigation method.
- New UI tests for header controls, history, parent navigation, and shortcuts.
- No domain or dependency changes.
