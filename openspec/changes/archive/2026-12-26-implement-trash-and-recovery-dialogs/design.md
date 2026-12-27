# Design

## Context

`TrashStore` already persists newest-first page/resource entries and `restoreTrashEntry` restores exact bytes; OS-30 exposes them through a modal dialog with explicit confirmation for permanent actions and integrates recovery review with the startup banner.

## Decisions

- `useTrashStore` owns entries/dialog/error state; `open()` loads `trash:list` and sorts newest-first deterministically by deleted-at then id; `restore` requires an active workspace, applies returned snapshot, reloads entries, and surfaces collisions as dialog role-alert error plus toast while keeping the entry; `removeEntry`/`emptyTrash` invoke their IPC channels and reload.
- `TrashDialog` uses `ModalDialog` with rows showing kind label, label, notebook root, relative path, and `Intl.DateTimeFormat` timestamp; each row exposes an accessible label summarizing all fields and Restore/Delete buttons; empty state uses existing catalog messages. Permanent delete and Empty Trash open `ConfirmDialog` with Cancel first and initially focused, destructive verb (`Delete Permanently`/`Empty Trash`) not bound to Return, Esc cancelling.
- Host `restoreTrashEntry` suppresses watcher paths and catches core `already-exists` restore collisions as `RouterError('already-exists')`, leaving occupying files and trash entry untouched. RecoveryDialog localizes title/buttons while existing startup banner Review flow remains the entry point.

## Diagram

```mermaid
classDiagram
    class TrashStore {
      +entries
      +dialogOpen
      +error
      +open()
      +close()
      +restore()
      +removeEntry()
      +emptyTrash()
    }
    class TrashDialog
    class ConfirmDialog
    class RecoveryDialog
    class TrashService {
      +restoreTrashEntry()
    }
    TrashDialog --> TrashStore
    ConfirmDialog --> TrashDialog
    TrashStore --> TrashService : trash:list/restore/delete/empty
    App --> TrashDialog
```

Dialog/store/service boundaries keep destructive confirmation local and restore/mutation semantics in host storage (SRP/DRY/KISS).

## Risks

- Two stacked modals for confirmations need focus/backdrop handling; ConfirmDialog cancel receives autofocus and Esc closes only the confirm while leaving Trash open; tests assert button order/focus and no mutation on cancel/Esc.
- Trash restore without an open notebook cannot refresh snapshot; store reports a clear error and leaves entries intact.
