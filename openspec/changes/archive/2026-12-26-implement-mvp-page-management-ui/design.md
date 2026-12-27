# Design

## Context

Page identity follows base paths; renaming/moving a page carries its bundle, rewrites relative links in other/moved notes, and any open descendant follows to the remapped path preserving view mode/history. Delete snapshots exact subtree + persists trash before removal and exposes Undo toast. Dialogs must keep validation inline and never overwrite collisions.

## Decisions

- Core store helper `applyPageMutation(result)` applies new snapshot, remaps activeBasePath/contentPath when inside old subtree via core `remapPath`, updates activePage paths/display title, remaps `NavigationHistory`, expands new ancestors, and keeps Edit mode. Delete clears active/editor state if open page is within deleted subtree; history entries left/remapped naturally.
- `ContextMenu.vue` teleports fixed-position menu (`role=menu`, `menuitem` buttons), auto-focuses first item, supports ArrowUp/Down wrapping, Return/Space activation, Escape/outside pointer close; triggered by right-click or Menu key/Shift+F10 with fallback position near sidebar.
- `RenamePageDialog` uses ModalDialog title `Rename Page`, single labelled TextField with initial title/focus, Cancel before affirmative Rename, Enter submits, inline error from store/service collision; `MovePageDialog` lists root plus all pages excluding target and descendants as radio destinations, Cancel before Move, initial focus on list, inline error; both return focus on close.
- Context actions flush pending edits like Done before opening dialogs/actions; if flush fails (save/conflict) action aborts and Edit retains banner. New Page creates next untitled inside current/open page's folder (root when none); New Subpage targets clicked page parent folder.
- Delete calls service pages:delete (persistent trash) then shows `Page deleted` toast with Undo restoring snapshot+removing trash entry via pages:restore-deleted; errors toast. Page Menu header appears only on Read/Resources page surfaces (not Edit), items Move…, Properties, Delete; Properties placeholder until properties change.
- Service ensures rename/move link rewrite; tests verify referencing note links updated.

## Diagram

```mermaid
classDiagram
    class NotebookStore {
      +renamePage(base, title)
      +movePage(base, parent)
      +deletePage(base)
      +restoreDeleted(snapshot, trashId)
      +applyPageMutation()
    }
    class RenamePageDialog
    class MovePageDialog
    class ContextMenu
    class PageContextActions {
      +flushThen(action)
    }
    NotebookStore --> NotebookService : IPC mutations
    RenamePageDialog --> NotebookStore
    MovePageDialog --> NotebookStore
    ContextMenu --> PageContextActions
    PageContextActions --> NotebookStore
```

One mutation path in the store applies snapshot/path remapping/history updates for every rename/move/delete entry point (SRP/DRY/KISS).

## Risks

- Dialog inline errors must keep dialog open and files untouched: service validates collisions before moving; store catches error and passes message to dialog.
- Toast Undo after delete/rename edge cases: restore collision rejected with error toast; undo removes trash entry only on success.
