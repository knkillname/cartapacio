# Proposal

## Why

The Rename Page menu action is a placeholder. Renaming must update the page H1,
its path, its namespace, and every affected link, but users need to see the
impact before committing and must not be able to collide with an existing page.

## What Changes

- Add `RenamePage.preview`, which computes the exact pages, files, links, and
  unmanaged HTML links a rename will affect without writing.
- Add an `Adw.Dialog` with a prefilled page name, path preview, impact summary,
  validation message, Cancel, and Rename.
- Disable Rename for invalid names, unchanged names, and case-insensitive
  collisions.
- Execute the existing `RenamePage` service, rescan the vault, navigate to the
  renamed page, and show a summary toast.
- Wire `win.rename-page`; keep it page-only.

## Capabilities

### New Capabilities

- `page-rename`: rename impact preview, validation, collision refusal, and the
  Rename Page dialog.

### Modified Capabilities

None.

## Impact

- `RenamePage` gains a preview method backed by the existing rewriter.
- `CartapacioWindow` gains the rename dialog and handler.
- New integration and UI tests.
