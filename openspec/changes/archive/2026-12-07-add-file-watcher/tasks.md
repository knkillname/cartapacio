# Tasks

## 1. Watcher port and event model

- [x] 1.1 Add `FileEventKind`, `FileEvent`, and the `FileWatcher` protocol; verify the port imports without Gio.
- [x] 1.2 Add hidden-path and symbolic-link filtering helpers; verify hidden files and links are ignored.

## 2. Gio adapter

- [x] 2.1 Add recursive `GioFileWatcher` start and stop; verify nested directories are monitored and stopped cleanly.
- [x] 2.2 Map Gio events to created, modified, deleted, and moved; verify each event kind.
- [x] 2.3 Add directory monitor creation and release; verify files in newly created directories are observed.
- [x] 2.4 Add debounce batching and drain; verify a burst arrives as one batch and drains once.
- [x] 2.5 Add self-write suppression; verify one suppressed event is skipped and later events surface.

## 3. Integration verification

- [x] 3.1 Add Gio main-context integration tests; verify start, event delivery, stop, and recursive monitoring.
- [x] 3.2 Update the import-boundary test and verify the domain watcher port stays GTK-free.
- [x] 3.3 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 3.4 Run `hatch test --cover` and verify the suite passes and the project coverage gate is satisfied.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
