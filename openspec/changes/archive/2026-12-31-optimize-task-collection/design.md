# Design

## Context

`collectPendingTasks` reads all note paths, parses each note, and calls `extractTasks(note.body)`; `extractTasks` invokes `parseMarkdown(body)` with full micromark/mdast machinery unless a root is supplied. On large notebooks this dominates task view latency.

## Goals / Non-Goals

**Goals:**
- Scan each note linearly with fence state and candidate checkbox prefilter.
- Cache task summaries per page with `size`/`mtime`/content identity invalidation.
- Keep offsets and completion semantics byte-exact.

**Non-Goals:**
- No change to task syntax, annotation metadata, task view UI, or document AST APIs used by other features.
- No new persistent file inside notebooks.

## Decisions

Implement a line-oriented scanner that tracks fenced code blocks, indentation/list markers, and checkbox markers, using the same accepted list markers as Markdown task lists; reuse a quick probe (`[ ]`/`[x]`/`[X]` and list marker) to skip large bodies. Store per-page `TaskEntry[]` in the disposable workspace cache/index keyed by stat identity; invalidate and recompute on save/complete/delete/watcher events.

```mermaid
flowchart TD
  A[collectPendingTasks] --> B{Task cache valid by path+stat?}
  B -->|yes| C[Reuse cached task entries]
  B -->|no| D{Contains task marker probe?}
  D -->|no| E[Cache empty result]
  D -->|yes| F[Linear lexical scanner with fence state]
  F --> G[Cache entries with exact offsets]
  C --> H[Merge ordered pending tasks]
  E --> H
  G --> H
```

```mermaid
classDiagram
  class TaskScanner {
    +scan(body) TaskEntry[]
  }
  class TaskCache {
    +get(path, stat) TaskEntry[]
    +set(path, stat, entries)
    +invalidate(path)
  }
  class TaskCollector {
    +collectPendingTasks()
  }
  TaskCollector --> TaskCache : stat-key lookup
  TaskCollector --> TaskScanner : changed pages only
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `TaskScanner` detects task markers and offsets from source text; `TaskCache` stores/validates per-page summaries; `TaskCollector` merges ordered pending tasks. None of these owns document rendering or productivity parsing.
- **Open/Closed (OCP):** `TaskScanner` is a pure function/port that can be shared by task collection, productivity task parsing, and future previews; cache storage can change without changing task aggregation ordering.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** the cache exposes only stat-keyed `get`/`set`/`invalidate` for task entries; the collector does not require Markdown AST nodes or storage-specific details.
- **Dependency Inversion (DIP):** core task scanning depends on strings/offsets; the host supplies cache invalidation events and storage reads. No Electron/Vue dependencies enter core.
- **KISS:** use a line-oriented fence-aware scanner with a fast candidate probe rather than building an AST; keep nested task behavior bounded to the existing accepted task-list grammar and verify parity with the current `extractTasks` tests.
- **DRY:** consolidate task-like list scanning with productivity's existing top-level list scanner into one shared lexical list/task utility, and let productivity/tasks consume that utility instead of maintaining two different scanners. Cache invalidation uses the shared WorkspaceIndex mutation hooks.
- **Design adjustment:** replaced the initial standalone scanner with a shared lexical list/task util and made the task cache part of `WorkspaceIndex`; added parity tests against the previous AST-based extraction before removing the old path.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `0b4205c`): direct `collectPendingTasks` 2377.4 ms → 101.8 ms (23.36×), service `collectTasks` first 2284.0 ms → 36.3 ms (62.88×) and warm 2250.9 ms → 34.7 ms (64.81×), all with 305 identical pending tasks.
