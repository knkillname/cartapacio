# Proposal

## Why

A page written by a newer Cartapacio may use a newer schema. Treating it as
editable would risk rewriting fields or a body the current version does not
understand.

## What Changes

- Recognize pages whose `schema-version` is newer as readable pages.
- Show a persistent "Newer Page Format" banner with Details.
- Disable editing, the page menu, rename, move, delete, child creation, and
  attachments for that page.
- Never write the page header or body.
- Keep older supported schemas editable.
- Continue indexing newer bodies for search.
- Add integration and UI tests.

## Capabilities

### New Capabilities

- `newer-schema`: read-only handling for pages newer than the supported schema.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` tracks the newer-schema banner and details dialog.
- Page actions and save paths guard against unsupported schemas.
- New integration and UI tests.
