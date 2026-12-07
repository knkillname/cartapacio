# Proposal

## Why

Cartapacio must react when the Wiki Folder changes outside the application,
and it must ignore the changes it makes itself. A debounced, recursive watcher
keeps the reader, tree, and search index consistent without polling the vault.

## What Changes

- Add a `FileWatcher` port with start, stop, drain, and self-write suppression.
- Add a `GioFileWatcher` adapter using recursive `Gio.FileMonitor` instances.
- Classify created, modified, deleted, and moved events.
- Debounce and batch bursts into one callback or drain result.
- Add and remove directory monitors as directories appear and disappear.
- Skip hidden entries and symbolic links.
- Suppress the next event for paths recorded as self-writes.

## Capabilities

### New Capabilities

- `file-watching`: recursive, debounced filesystem change notifications with
  self-write suppression.

### Modified Capabilities

None.

## Impact

- New domain watcher port and event value object.
- New Gio infrastructure adapter; the domain stays GTK-free.
- New integration tests using Gio's main context.
- No UI wiring yet.
