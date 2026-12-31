# Design

## Context

`computePageInformation` reads every note, parses every body with `parseMarkdown`, classifies each link with repeated storage stats, and scans `otherPages` linearly. The benchmark notebook shows ~3.2 s for one Properties query with 18 backlinks. Link rewrite similarly needs to identify referencing notes; a maintained adjacency map turns both into degree-proportional work.

## Goals / Non-Goals

**Goals:**
- Keep `Map<targetContentPath, Set<sourceContentPath>>`, `Map<sourceContentPath, ResolvedLink[]>`, and `Map<tag, Set<pageBasePath>>` disposable per workspace.
- Update only affected graph entries on page mutations and watcher-driven refresh.
- Memoize `classifyLink` results per target and symlink status for one refresh generation.
- Preserve exact link/backlink ordering and exclusion semantics.

**Non-Goals:**
- No persistent shadow database or link cache inside notebooks.
- No change to Markdown link syntax, external anchors, or ignored/symlink security rules.

## Decisions

Build graph entries from the same parsed documents used during reconcile; store only resolved target paths plus minimal source metadata required for sorting/snippets. On save/rename/move/delete, replace just that page's outgoing edges and reverse-index entries; remap moved subtree target keys. Provide a generation token so stale async graph updates cannot overwrite newer refresh state.

```mermaid
classDiagram
  class LinkGraph {
    +outgoing: Map~RelPath,LinkEdge[]~
    +backlinks: Map~RelPath,Set~RelPath~~
    +tags: Map~string,Set~RelPath~~
    +replacePage(base, edges, tags)
    +removePage(base)
    +remapPage(oldBase, newBase)
    +queryInfo(base)
  }
  class PageInfoService {
    +computePageInformation(base)
  }
  class LinkClassifier {
    +classifyLink(target, generation)
  }
  LinkGraph --> LinkClassifier : memoized targets
  PageInfoService --> LinkGraph : adjacency query
```

```mermaid
sequenceDiagram
  participant Editor
  participant Store as notebook store
  participant Host as NotebookService
  participant Graph as LinkGraph
  participant Props as Properties
  Editor->>Host: save/rename/delete mutation
  Host->>Graph: update affected edges/tags
  Props->>Graph: query backlinks/see-also/related
  Graph-->>Props: indexed page links
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** the draft mixed reverse backlinks, outgoing links, and tag membership in one `LinkGraph`. The adjusted design splits pure `LinkGraph` (edge adjacency), `TagIndex` (tag membership), and a thin `PageInfoQuery` facade that composes them; link classification memoization remains its own collaborator.
- **Open/Closed (OCP):** graph consumers ask for `backlinks(target)`, `outgoing(source)`, and `related(targetTags)` through the facade; adding another indexed query does not change edge storage or classification code.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** every index is disposable and exposes only the minimal query/update methods it owns. The graph does not depend on Properties UI DTOs; the host composes DTOs from graph results.
- **Dependency Inversion (DIP):** core graph APIs depend on page base paths, parsed link destinations, and storage port callbacks, not on Vue/DOM or Electron services. The host can rebuild the graph in a worker and hand back plain edges.
- **KISS:** maintain only resolved paths needed for backlinks/rewrites and minimal sort metadata; do not persist a second database or store full parsed ASTs. Rebuild from disk when the disposable graph is missing or a generation is invalidated.
- **DRY:** add one per-workspace `WorkspaceIndex` coordinator that owns graph/tag/task/productivity-summary updates from the same parsed page change set, avoiding separate full scans in Properties, tasks, search, and productivity. Link rewrite uses the same resolved targets as backlinks instead of re-parsing for candidate discovery.
- **Design adjustment:** introduced the `WorkspaceIndex` aggregate and split `LinkGraph`/`TagIndex`; rename/move updates both outgoing and incoming edges with explicit key remapping, while malformed/ignored/symlink targets are excluded by the shared classifier.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `7bc265f`): `service.pageProperties` warm 5696 ms → 2.58 ms (2208×; 18 backlinks and 68 related pages unchanged), standalone `computePageInformation` 3127 ms → 254.5 ms (12.3×), end-to-end `service.rename` 203.4 ms → 66.9 ms (3.04×) via graph candidate selection. Service open rose 1023 ms → 1401 ms because the disposable graph is built once during open and then reused by Properties and mutations.
