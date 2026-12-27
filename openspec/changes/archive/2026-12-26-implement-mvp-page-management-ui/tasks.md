# Tasks

## 1. Page management UI and store mutations

- [x] 1.1 Implement ContextMenu, RenamePageDialog, MovePageDialog components and store mutation actions (rename/move/delete/restore + path/history remapping/descendant following); wire sidebar context menus, header Page Menu, New Page/New Subpage, Delete toast Undo, and context flush guard in App.
- [x] 1.2 Add component/store tests for dialogs/context menu/mutation flows and service test for referencing-link rewrite on rename/move.

## 2. Documentation update

- [x] 2.1 Record page management UI implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify mutation/remap/dialog helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
