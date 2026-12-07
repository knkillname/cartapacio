# Proposal

## Why

The window only has a two-item placeholder page menu. The HIG requires a primary
menu above the sidebar, a page menu in the content header, and context menus for
sections and pages. The actions can be placeholders until later changes, but the
menu structure and accessibility must be in place now.

## What Changes

- Add a primary menu above the sidebar list with Preferences, Keyboard
  Shortcuts, Help, and About Cartapacio.
- Expand the content-header page menu with New Child Page, Rename, Move, Add
  Attachment, Copy Link, and Delete.
- Add section and page context menus to the sidebar and section overview.
- Open context menus with secondary click and `Menu`/`Shift+F10`.
- Group items with `Gio.Menu` sections and keep each menu within 3–12 items.
- Give icon-only menu buttons tooltips and accessible names.
- Register placeholder window actions for every menu item.
- Keep Close and Quit out of the primary menu.

## Capabilities

### New Capabilities

- `menus`: primary, page, and context menu structure, placement, grouping, and
  accessibility.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` gains menu models, a primary menu button, and context
  popovers.
- New placeholder window actions.
- New UI tests for menu structure, placement, and context menus.
