# Design

## Context

Edit view saves only on explicit actions: Done, Ctrl+S, navigation, window close, or quit. Dirty state is content-based (title/body vs loaded baseline) so reverting writes nothing. Save conflicts are immediate responses to save attempts; watcher updates never overwrite dirty content. Recovery snapshots live outside notebooks under state/recovery keyed by root+relative path.

## Decisions

- CodeMirror 6 `EditorView` per page (state recreated on contentPath change to scope undo history); `history()`/`historyKeymap` with Mod-z/Mod-Shift-z; `lineWrapping`; update listener emits value; external value changes dispatch full replace only when different preserving undo history across theme/layout changes; basic theme uses CSS variables/monospace.
- Store editor state: `savedTitle`, `savedBody`, `titleDraft`, `bodyDraft`, `baseline`, `saveError`, `conflict`, `conflictModalOpen`, `titleError`, `saving`, `recoverySnapshots`. Dirty = exact title/body difference. Content pages use raw note title (empty placeholder) and baseline; drafts use display title as initial title with null baseline; drafts materialize only on modified save (service writes new note body unchanged without automatic heading).
- Save flow: calls `pages:save`; saved updates baseline/drafts/activePage, clears errors/conflict, discards matching recovery snapshot; conflict sets conflict type + opens ConflictDialog; IPC failure sets persistent Retry banner keeping Edit. Reload reloads disk page and resets drafts/baseline; Overwrite uses force for modified note, Recreate uses force for missing (service creates note exclusively); non-note never overwritten; Cancel closes modal/keeps edits + persistent conflict banner.
- Flush: `flushPending()` returns true when not dirty or save succeeds; conflicts/failures return false and block navigation/close. All page navigation/link/draft actions call flush first. App `onBeforeClose` awaits flush then `bridge.resolveClose(ok)`; failed close keeps window/Edit/banner.
- Title commit (existing content): save current title/body first, then `pages:rename` to slugged new title (updates filename/folder/yaml title/rewrites links), remap active/history paths and snapshot; collision/error shows inline title error and restores old file/focus. Pending/missing drafts just update draft title/savedTitle. Escape reverts titleDraft; blur suppressed after Escape.
- Mode: Edit header shows only Done; `Ctrl+E` from Read enters Edit, from Edit flushes and returns Read on success; `Ctrl+S` saves without leaving. Navigation existing opens Read, drafts/created open Edit.
- Recovery snapshots: debounced capture while dirty; startup `recovery:list` shows persistent "Unsaved changes recovered" banner with Review opening modal list; Restore loads page in Edit with snapshot title/body in memory; Discard removes snapshot; save/discard clears snapshot.

## Diagram

```mermaid
classDiagram
    class EditView
    class CodeMirrorAdapter
    class ConflictDialog
    class RecoveryDialog
    class NotebookStore {
      +dirty()
      +savePage(force?)
      +flushPending()
      +commitTitle()
      +toggleEditMode()
      +loadRecovery()
      +restoreRecovery()
      +discardRecovery()
    }
    class NotebookService {
      +savePage()
    }
    EditView --> CodeMirrorAdapter
    EditView --> NotebookStore
    ConflictDialog --> NotebookStore
    RecoveryDialog --> NotebookStore
    NotebookStore --> NotebookService : pages:save / pages:rename / recovery:*
```

All editor intent flows through one store state machine, keeping save/flush/conflict/recovery rules consistent across navigation and window close (SRP/DRY/KISS).

## Risks

- Title commit uses save+rename (two disk writes) to preserve dirty body; rename failures show inline error and keep old file; tests cover collisions/revert/empty title.
- Conflict modal must never be triggered by watcher updates; only explicit save/flush sets conflict state.
