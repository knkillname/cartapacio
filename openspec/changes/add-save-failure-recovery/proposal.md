# Proposal

## Why

A failed page save must never discard the editor buffer. Users need a clear
reason, a Retry action, details, and a close path that refuses to lose content.

## What Changes

- Turn the save-failure banner into "Could Not Save Page" with Retry.
- Classify failures as invalid, permission, disk-full, or transient.
- Keep the buffer and undo history while showing details.
- Retry transient failures up to three times; expose manual Retry.
- Hold the window open when closing would lose unsaved content.
- Add save-failure and atomic-replacement tests.

## Capabilities

### New Capabilities

- `save-recovery`: save-error classification, Retry, details, autosave retry
  policy, and close safety.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` stores save error state, details, retry counters, and a
  public retry/close-safety API.
- Existing editor and atomic-write coverage expands.
