# Proposal

## Why

Users need a deliberate Trash dialog to review retained page/resource deletions, restore them safely without collisions, permanently delete single entries or empty trash only after HIG destructive confirmations, and review recovered unsaved snapshots from the startup banner.

## What Changes

- Add Trash Pinia store with newest-first entry loading, restore collision error state/toast, permanent delete/empty actions, and snapshot application; wire Main Menu Trash action to open TrashDialog.
- Add TrashDialog listing kind/label/path/notebook/deletion time with accessible rows, empty/loading/error states, Restore/Delete actions, and Close/Empty Trash footer; add ConfirmDialog with Cancel-first focused buttons, Esc cancel, and destructive specific verbs not bound to Return.
- Localize trash/recovery dialog controls with existing catalog messages; update RecoveryDialog title/actions; make host restore-trash-entry map page restore collisions to structured already-exists errors with watcher suppression; add service collision and store/App dialog tests.

No spec-level behavior changes (implements notebook-trash and recovery dialogs).
