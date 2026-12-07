# Proposal

## Why

The section context-menu actions are registered but their dialogs are missing.
Users need to rename or move sections, see the impact, and keep every descendant
path and link coherent without changing page H1s.

## What Changes

- Add `RenameSection.preview` and `MoveSection.preview` using the existing
  rewriter in memory.
- Add Rename Section and Move Section dialogs with prefilled names or
  destination pickers, path previews, impact summaries, validation, and
  collision refusal.
- Execute the existing section services, rescan, navigate to the new section,
  and show a summary toast.
- Wire `win.rename-section` and `win.move-section` as section-only actions.
- Keep all page H1s unchanged.

## Capabilities

### New Capabilities

- `section-operations`: section rename/move previews, dialogs, validation,
  execution, and feedback.

### Modified Capabilities

None.

## Impact

- Section services gain preview methods.
- `CartapacioWindow` gains the section dialogs and handlers.
- New integration and UI tests.
