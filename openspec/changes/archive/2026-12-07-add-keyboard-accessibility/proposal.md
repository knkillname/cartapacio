# Proposal

## Why

Core tasks must be reachable without a pointer, and assistive technology needs
meaningful names and focusable surfaces. Several actions already had keyboard
paths, but they were not all exposed in the shortcuts dialog and some large
surfaces were not explicitly focusable.

## What Changes

- Add accelerators for New Child Page, Rename Page, Move Page, and Add Attachment.
- Add a Page section to the Keyboard Shortcuts dialog.
- Make the sidebar, section list, search results, search entry, editor, and
  preview explicitly focusable.
- Give the major lists and content surfaces accessible labels.
- Add UI tests for accelerators, focusability, icon labels, shortcuts, context
  menus, and row activation.

## Capabilities

### New Capabilities

- `keyboard-accessibility`: keyboard accelerators, focusable controls,
  accessible names, and shortcut discoverability.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` accelerators and shortcut dialog entries.
- `PreviewView` makes the WebView focusable.
- New `tests/ui/test_keyboard.py`.
