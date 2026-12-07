# Proposal

## Why

The Delete actions are placeholders. Users need to remove pages or sections
safely, see the consequences first, and recover content from the platform
trash instead of losing it silently.

## What Changes

- Add a Gio-backed `TrashService` and repository `trash_page`/`trash_section`
  primitives.
- Add `DeletePage` and `DeleteSection` services with consequence previews:
  pages, attachments, and inbound links.
- Add an `Adw.AlertDialog` that names the target and consequences, defaults to
  Cancel, and uses a destructive Delete response.
- Delete a page file and its namespace, or a whole section subtree.
- Invalidate the search index and rescan the vault after deletion.
- Show "Page Deleted" or "Section Deleted" toasts.
- Wire `win.delete-page` and `win.delete-section` as type-specific actions.

## Capabilities

### New Capabilities

- `deletion`: trash-backed page and section deletion, consequence previews,
  confirmation, and refresh behavior.

### Modified Capabilities

- `vault-repository`: add trash primitives.

## Impact

- New `cartapacio.infrastructure.trash` module and repository methods.
- New deletion services and window dialog.
- New integration and UI tests.
