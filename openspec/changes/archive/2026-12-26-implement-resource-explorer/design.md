# Design

## Context

Resource bundles are sibling folders of page bases; valid subpages and their own bundles must be excluded from parent ownership. Trash persistence must precede deletion so failures leave originals untouched; toast Undo uses the persistent trash entry and consumes it. Header controls follow the contextual visibility policy from notebook-interface.

## Decisions

- Core `listPageResources` walks the bundle recursively, skipping hidden/symlink/other entries, ignored folders, direct subpage base trees, and subpage `<base>.md` files using the scanned page tree; results are sorted by bundle-relative path. Add materializes missing content files via `ensurePageMaterialized` then writes selected files with collision-safe `name-N.ext` candidates using `writeExclusive`; rename validates one safe segment, rejects collisions, and service rewrites referencing Markdown via core `rewriteAssetLinks`.
- Host `resources` operation module handles list/add/rename/delete; delete snapshots exact bytes, persists resource trash via `TrashStore.persistResource`, then removes and returns trash id. Service `restoreTrashEntry` branches on resource kind, rejects occupied targets with `already-exists`, restores exact bytes exclusively, removes trash entry, and refreshes snapshot.
- Renderer `useResourcesStore` owns list/presentation/actions, updates snapshot and refreshes the active page after materialization/link rewrite, shows `Resource deleted` toast with Undo calling `trash:restore`, and opens assets through validated `opener:open-asset`. `ResourcesView` supports grid/list and per-entry open/rename/delete; `RenameResourceDialog` keeps inline errors; header Resources toggle is temporary (`contentView: 'resources'`), navigation/Edit leave it, and Tasks/Edit hide it per policy. Main registers resources channels with a native multi-file chooser hook and localized dialog title.

## Diagram

```mermaid
classDiagram
    class ResourcesCore {
      +listPageResources()
      +addPageResources()
      +renameResourceFile()
      +snapshotResourceFile()
    }
    class ResourcesOperation {
      +listResourcesOperation()
      +addResourcesOperation()
      +renameResourceOperation()
      +deleteResourceOperation()
    }
    class TrashStore {
      +persistResource()
    }
    class ResourcesStore {
      +open()
      +add()
      +rename()
      +remove()
      +undoDelete()
      +openResource()
    }
    class ResourcesView
    class RenameResourceDialog
    ResourcesOperation --> ResourcesCore
    ResourcesOperation --> TrashStore
    ResourcesStore --> ResourcesOperation : IPC
    ResourcesView --> ResourcesStore
    RenameResourceDialog --> ResourcesStore
```

Resource ownership, mutation ordering, and UI state each live in one layer; trash persistence and link rewriting stay in host/core so failed operations leave originals untouched (SRP/DRY/KISS).

## Risks

- Resource operations refresh snapshot generation while Resources mode is active; store watcher reloads list, tests mock updated lists; active page refresh after materialization ensures later saves have a valid baseline.
- Rename dialog displays inline validation/collision errors while transport/filesystem failures also toast; originals stay unchanged because core validates before rename and links rewrite only after successful move.
