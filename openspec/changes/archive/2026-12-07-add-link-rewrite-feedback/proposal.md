# Proposal

## Why

Large renames and moves currently block the window with no feedback, can leave
navigation and editing looking available while files are changing, and report no
detail about raw HTML links they leave untouched.

## What Changes

- Add progress callbacks to page and section rename/move services.
- Run confirmed rewrites on a worker thread and reveal a thin progress bar only
  after three seconds.
- Disable editing, search, the page menu, new-page, and sidebar navigation while
  a rewrite runs.
- Report completion as "N links updated in M pages".
- Show a persistent banner when a rewrite fails and rolls back.
- Collect and display the raw HTML links left untouched.
- Add integration and UI tests for progress, busy state, success, failure, and
  unmanaged-link reporting.

## Capabilities

### New Capabilities

- `link-rewrite-feedback`: progress, busy state, completion counts, failure
  banners, and unmanaged-link reporting for rename/move operations.

### Modified Capabilities

- `vault-operations`: rename/move services accept progress callbacks and report
  unmanaged-link details.

## Impact

- `OperationSummary` gains unmanaged-link details.
- `_OperationEngine` reports per-page progress.
- `RenamePage`, `MovePage`, `RenameSection`, and `MoveSection` accept a progress
  callback.
- `CartapacioWindow` adds a rewrite progress bar, busy-state gating, worker-thread
  execution, failure banner text, and an unmanaged-link dialog.
