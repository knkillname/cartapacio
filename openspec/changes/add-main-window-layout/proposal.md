# Proposal

## Why

The current window is a single welcome placeholder. The reader needs the HIG
two-pane shell now so later changes can fill the sidebar tree and the content
stack without reshaping the window again.

## What Changes

- Replace the single toolbar view with `Adw.NavigationSplitView`.
- Add sidebar and content `Adw.NavigationPage`s with header placeholders.
- Add a content stack with welcome, no-selection, section, and page placeholders.
- Load a real Wiki Folder from `--vault` and show the no-selection state.
- Keep the welcome state and an Open Folder action when no valid vault is loaded.
- Add a sidebar visibility action for the collapsed adaptive layout.
- Add UI tests for the layout, placeholders, vault loading, and toggle.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: add the adaptive two-pane window layout, placeholder state
  machine, vault loading, and welcome Open Folder action.

## Impact

- `CartapacioWindow` gains the split view, content stack, and vault state.
- `CartapacioApplication` passes the parsed vault path to the window.
- Existing UI tests that expected the welcome page with a valid vault are
  updated to the new no-selection state.
- No new dependency.
