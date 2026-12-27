# Design

## Context

Host owns filesystem/config/state; renderer never touches Node/Electron. Opening a notebook validates canonical root, creates default config only for New Notebook empty folders, scans/reconciles marker-valid pages through StorageAdapter, restores last valid remembered page or initial configured/namesake flow, and records state outside notebooks. Watcher reconcile updates sidebar snapshot without dialogs.

## Decisions

- `ActiveWorkspace` holds issued WorkspaceRecord, NodeStorageAdapter, workspaceKey (sha256 prefix), raw config + parsed load/diagnostics, ignored folders, page tree, title/index map, generation, watcher stop, suppression window. Reconcile persists disposable index snapshot to app cache; snapshot DTO maps pages to titles from index.
- Open/new: validate real non-hidden non-symlink dir; new requires zero discovered pages and writes default config exclusively if absent; open never creates config. Restore remembered last page only if marker-valid page or pending page still exists and is not ignored; otherwise `planInitialPage` handles configured page (valid note or pending) with fallback notices or namesake/open/create. Created initial page opens in Edit (draft flag true) and is recorded.
- State/preferences use existing core formats/atomic storage; window-state writes merge fresh state to avoid clobbering notebook state. Mutations use suppression windows to ignore watcher echoes.
- Renderer `useNotebookStore` holds workspaceId/snapshot/active base/opened page and action methods via `window.cartapacio.request`; sidebar tree recursively renders rows with disclosure controls that toggle without selecting, selected/active non-color cue, and context menu events.
- Placeholders: illustration + Open Notebook…/New Notebook… when no notebook; neutral symbolic placeholder + New Page when empty notebook.

## Diagram

```mermaid
classDiagram
    class NotebookService {
      +openNotebookPath()
      +initialView()
      +listRecent()
      +refresh()
      +savePage()
    }
    class ActiveWorkspace
    class NotebookStore {
      +snapshot
      +activeBasePath
      +openNotebookDialog()
      +openRecent()
      +refresh()
    }
    class SidebarTree {
      +pages
      +activeBasePath
      +toggle(base)
    }
    NotebookStore --> NotebookService : IPC request()
    NotebookService --> ActiveWorkspace
    SidebarTree --> NotebookStore
```

The service is the single host authority; renderer stores/components are thin projections of snapshot DTOs and commands (SRP/DIP/KISS).

## Risks

- Two writers (main window-state and service app-state) share state.conf; main merges fresh state on window saves. Tests cover recent/last-page persistence.
- Initial page creation edge cases (malformed namesake, missing config page) are handled via core planner notices; tests cover new/existing/restore flows.
