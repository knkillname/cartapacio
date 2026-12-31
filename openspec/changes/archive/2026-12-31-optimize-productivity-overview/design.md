# Design

## Context

`readProductivityOverview` loads configured inbox/someday/actions/waiting notes and then iterates all `visiblePaths(pages)`, reading every body to inspect project metadata and tasks. On large notebooks this is proportional to all note bytes per view.

## Goals / Non-Goals

**Goals:**
- Extract lightweight project metadata/task counts once per indexed page; update incrementally.
- Keep configured layout note parsing exact and preserve diagnostics/ordering.
- Avoid any notebook-local shadow storage.

**Non-Goals:**
- No change to productivity layout UI, clipboard capture, clarify decisions, or annotation grammar.
- No new persistence inside notebooks or across workspaces.

## Decisions

Extend disposable `IndexedPage`-adjacent cache/workspace summary map with `{path, title, projectMeta, openTaskCount, actionCounts, diagnostics}` derived during reconcile/save when `parseProjectMetadata` finds project keys (or lightweight body scan for task summaries). Overview reads configured notes fresh and merges indexed project summaries; mutations invalidate only affected paths.

```mermaid
flowchart LR
  A[Reconcile/save changed page] --> B[Parse productivity summary]
  B --> C[Workspace summary index]
  D[readProductivityOverview] --> E[Configured inbox/actions/waiting/someday]
  D --> F[Indexed project summaries]
  E --> G[Build overview + diagnostics]
  F --> G
```

```mermaid
classDiagram
  class ProductivitySummaryCache {
    +summaries: Map~RelPath,ProjectSummary~
    +replace(path, summary)
    +remove(path)
  }
  class ProductivityOverview {
    +readProductivityOverview()
  }
  ProductivityOverview --> ProductivitySummaryCache : projects
  ProductivityOverview --> StorageAdapter : configured layout notes only
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `ProductivitySummaryExtractor` derives project metadata/task counts from changed pages, `WorkspaceIndex` stores summaries, and `readProductivityOverview` composes configured layout notes plus summaries. The overview no longer parses unrelated pages.
- **Open/Closed (OCP):** summary extractors can be extended with new project metadata fields without changing overview traversal; the overview consumes a summary query interface.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** workspace summary cache is disposable and keyed by path/stat; overview only needs read/replace/remove operations and configured-note storage reads.
- **Dependency Inversion (DIP):** core productivity depends on `StorageAdapter` and summary data, not Electron index persistence or Vue reactivity.
- **KISS:** store only compact project/task metadata needed by overview; keep configured inbox/actions/waiting/someday notes read fresh so their semantics stay exact. No shadow database inside notebooks.
- **DRY:** reuse the shared lexical task scanner from OS-80 and the same WorkspaceIndex mutation hooks/link-node invalidation; do not parse task lines or project metadata in a second independent pass.
- **Design adjustment:** summary extraction is hooked into the shared WorkspaceIndex change set and reuses shared task parsing; external/malformed behavior stays identical to a full parse via parity tests.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `a286ded`): `readProductivityOverview` with a warm `WorkspaceIndex` summary cache measured 63.30 ms → 0.98 ms (64.59×) with identical 0 projects/diagnostics results. Unit parity tests cover active/someday/done projects, malformed metadata, annotations, task counts, and mutation/rename/delete invalidation.
