# Proposal

## Why

The Move Page menu action is a placeholder. Moving a page must relocate its
file and namespace, rewrite inbound and outgoing links, preserve H1s, and let
the user choose a destination without relying on drag-and-drop.

## What Changes

- Add `MovePage.preview`, which computes the exact pages, files, links, and
  unmanaged HTML links a move will affect without writing.
- Add an `Adw.Dialog` with a destination picker, path preview, impact summary,
  validation message, Cancel, and Move.
- Exclude the current location and destinations inside the moved page from the
  picker.
- Execute the existing `MovePage` service, rescan the vault, navigate to the
  moved page, and show a summary toast.
- Wire `win.move-page` as a page-only action.

## Capabilities

### New Capabilities

- `page-move`: move impact preview, destination selection, execution, and the
  Move Page dialog.

### Modified Capabilities

None.

## Impact

- `MovePage` gains a preview method backed by the existing rewriter.
- `CartapacioWindow` gains the move dialog and handler.
- New integration and UI tests.
