# Design

## Context

Search lives in main-process trusted jobs streaming ordered batches; the renderer owns query generation, debouncing, cancellation, and display state. Tasks live in disk notes and are collected/completed through service IPC with watcher suppression and atomic writes. Content view is a shell-level mode (`content`/`search`/`tasks`) so closing search/tasks restores the previous page and Edit state.

## Decisions

- `notebook` store gains `contentView` plus `openSearchView`/`closeSearchView`/`openTasksView`/`closeTasksView` that remember the pre-search view; workspace switches reset to `content`; when `tasks-explorer` is removed from `activePlugins`, Tasks view leaves back to content and the toggle hides.
- `useSearchStore` owns query, sorted incremental results, busy/done/error, `generation`, current `requestId`, and focus request. Query changes debounce (80ms) and supersede: cancel in-flight request via bridge `cancel`, bump generation/token, clear results, call `search:start`. Stale `search:batch`/`search:done` events (different generation/workspace or closed search) are ignored. `open` flushes Edit first and aborts on failed save; `close` cancels and restores prior view; activation closes search and opens the page via `openContentPath` (pending results open Edit drafts without writing); notebook snapshot generation changes refresh the active query.
- `useTasksStore` collects via `tasks:collect`, filters pending tasks by exact marker identity on completion, toasts errors without removing rows, opens source notes via normal page navigation, and reloads on snapshot generation changes while Tasks view is active (ignored folder edits, watcher refresh). `tasks-explorer` plugin gating hides the toggle and leaves Tasks view.
- `SearchBar` is focused on open and closes on Escape; `SearchView` shows guide (`Search Pages`), searching (`Searching…`), `No Results`, or an accessible `listbox` of options with title/path/snippet labels and Arrow/Home/End/Return handling. `TasksView` shows `No Pending Tasks` placeholder or rows with checkbox `aria-label="Complete task: …"` and a text button opening the source note.
- App routes `search:batch`/`search:done` events to the search store, handles `Ctrl+F`, header toggles (hidden in Edit per policy), and watcher-driven snapshot changes already flow through `applyExternalSnapshot` → stores' snapshot watchers.

## Diagram

```mermaid
classDiagram
    class NotebookStore {
      +contentView
      +openSearchView()
      +closeSearchView()
      +openTasksView()
      +closeTasksView()
    }
    class SearchStore {
      +query
      +results
      +open()
      +close()
      +schedule()
      +handleEvent()
      +activate()
    }
    class TasksStore {
      +tasks
      +load()
      +toggle()
      +complete()
      +openTask()
    }
    class SearchView
    class SearchBar
    class TasksView
    SearchBar --> SearchStore
    SearchView --> SearchStore
    TasksView --> TasksStore
    SearchStore --> NotebookStore : flush/navigation
    TasksStore --> NotebookStore : navigation
    SearchStore --> NotebookStore : contentView
```

Single stores own query/cancellation and task mutation lifecycles; views stay presentational, and shell navigation remains one path (SRP/DRY/KISS).

## Risks

- Events can arrive before `search:start` response resolves: local generation/token is authoritative; a stale start response immediately cancels its returned requestId.
- Task completion offsets refer to source body; exact marker match is required and failures leave the task row untouched.
