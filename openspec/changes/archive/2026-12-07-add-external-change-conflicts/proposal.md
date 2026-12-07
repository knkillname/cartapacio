# Proposal

## Why

The vault can change outside Cartapacio. Without watcher integration the reader
can display stale content or overwrite external edits silently. Removing a
page's header or making the folder read-only also needs a clear explanation.

## What Changes

- Start a `GioFileWatcher` for every loaded vault and stop it on close.
- Reload a clean current page when its file changes externally.
- Keep a dirty buffer and show a persistent "Page Changed on Disk" banner with
  Review.
- Offer Reload, Keep Mine, and Cancel in the review dialog.
- Remove externally invalid pages from the tree and explain why.
- Suppress self-writes from autosave and pause the watcher during rewrites.
- Show a read-only banner and disable editing when the page or vault is not
  writable.
- Add UI and integration tests.

## Capabilities

### New Capabilities

- `external-changes`: watcher integration, clean reloads, conflict resolution,
  invalid-page removal, self-write suppression, and read-only feedback.

### Modified Capabilities

None.

## Impact

- `CartapacioWindow` owns a watcher and external-change state.
- `Autosave` gains a configurable delay for deterministic conflict tests.
- New UI and integration tests.
