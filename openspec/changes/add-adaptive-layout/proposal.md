# Proposal

## Why

The window must remain usable from 360 px through large desktop sizes. The
existing split view had no breakpoints, no content-width clamp, and no primary
menu in the content header when the sidebar collapsed.

## What Changes

- Add narrow and wide `Adw.Breakpoint`s.
- Collapse the sidebar below 500 px and show a sidebar toggle.
- Hide back/forward buttons at narrow widths, keeping Alt+arrow shortcuts.
- Show a content-header primary menu when the sidebar is collapsed.
- Wrap page content in an `Adw.Clamp` with a 1000 px maximum.
- Verify preview code/tables remain horizontally scrollable.
- Add adaptive UI tests.

## Capabilities

### New Capabilities

- `adaptive-layout`: responsive breakpoints, sidebar collapse, narrow-header
  actions, and content width constraints.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` installs breakpoints and adds a narrow-layout menu button.
- Page content is wrapped in a clamp.
- New `tests/ui/test_adaptive.py`.
