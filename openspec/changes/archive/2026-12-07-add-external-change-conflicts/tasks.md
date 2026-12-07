# Tasks

## 1. Watcher integration

- [x] 1.1 Start a watcher per loaded vault, stop it on close, and pause it during rewrites.
- [x] 1.2 Handle batches for the current page and for structural changes.
- [x] 1.3 Suppress autosave and explicit keep-mine writes.

## 2. Conflicts and invalid pages

- [x] 2.1 Reload clean pages silently.
- [x] 2.2 Add the persistent conflict banner and Cancel / Keep Mine / Reload dialog.
- [x] 2.3 Remove invalid pages from the tree with an explanation.
- [x] 2.4 Add the read-only banner and editing gate.

## 3. Tests and verification

- [x] 3.1 Add `tests/ui/test_external_changes.py` for reloads, conflicts, invalid pages, self-writes, and read-only state.
- [x] 3.2 Add `tests/integration/test_watcher_self_write.py`.
- [x] 3.3 Run `hatch check` and the full suite (567 passed).

## Workflow follow-up

- Archive the change after review.
- Reconcile design wording with the implemented API before archiving.
