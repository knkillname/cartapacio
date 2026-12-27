# Proposal

## Why

Users need the complete page-management loop in the MVP: New Page/New Subpage without title dialogs, inline/context rename and Move dialogs with inline validation/collisions, Delete with persistent trash snapshot and toast Undo, open descendant following page moves/renames, and link rewriting through the UI.

## What Changes

- Add reusable accessible ContextMenu component (pointer/keyboard positioned, arrow/Return/Esc navigation) and RenamePageDialog/MovePageDialog modal actions with Cancel-first HIG buttons, initial focus, inline errors, and destination list excluding target/descendants.
- Extend notebook store with renamePage/movePage/deletePage/restoreDeleted mutation actions applying refreshed snapshots, remapping active page/descendant paths and navigation history, clearing open page on delete, and creating subpages in the targeted parent folder.
- Wire sidebar row context menus (New Subpage, Rename…, Move…, Properties, Delete), header Page Menu (Move…, Properties, Delete) with header visibility policy, Delete toast with Undo, and context-action pending save flush; add component/store/service link-rewrite tests.

No spec-level behavior changes (implements adapted specs).
