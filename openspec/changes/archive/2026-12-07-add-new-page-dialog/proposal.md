# Proposal

## Why

The New Page actions are placeholders, so users cannot create a page from the
application. Creating a page must produce a valid Cartapacio document, refuse
invalid names and collisions, and open the result in the editor.

## What Changes

- Add a `CreatePage` application service that validates the parent and
  destination, creates a page with the contract header and H1, and writes it.
- Add `PageRepository.create_page` so missing namespace directories are created
  lazily.
- Add an `Adw.Dialog` with a page-name entry, location picker, path preview,
  validation message, Cancel, and Create.
- Preselect the current section or page namespace.
- Disable Create for invalid names and case-insensitive collisions.
- Wire `Ctrl+N`, `win.new-page`, and `win.new-child-page`.
- Reload the vault, open the new page in Edit, and show a "Page Created" toast.

## Capabilities

### New Capabilities

- `page-creation`: creating pages, lazy namespaces, validation, collision
  refusal, and the New Page dialog.

### Modified Capabilities

- `vault-repository`: add the `create_page` primitive.

## Impact

- New `CreatePage` service and repository method.
- `CartapacioWindow` gains the New Page dialog and actions.
- New integration and UI tests.
