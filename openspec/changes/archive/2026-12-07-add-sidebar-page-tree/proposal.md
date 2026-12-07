# Proposal

## Why

The two-pane shell has an empty sidebar. Users need to browse sections and pages
from the vault, expand namespaces, select content, and return to the same
expansion state after a restart.

## What Changes

- Populate the sidebar from the scanned vault tree.
- Render sections and pages with symbolic icons, expanders, and
  `.navigation-sidebar` styling.
- Select a section or page and switch the content placeholder accordingly.
- Show an `Adw.StatusPage` when the sidebar has no vault or no pages.
- Persist expanded section paths in GSettings and restore them on launch.
- Bind F9 to the existing sidebar toggle.
- Add UI tests for the tree, selection, empty state, expansion, and shortcut.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: add the sidebar page tree, selection behavior, empty state,
  expansion persistence, and F9 shortcut.

## Impact

- `CartapacioWindow` builds a `Gtk.TreeListModel` from the vault tree.
- A new `expanded-sections` GSettings key and typed settings accessors.
- Sidebar UI tests; no domain changes.
