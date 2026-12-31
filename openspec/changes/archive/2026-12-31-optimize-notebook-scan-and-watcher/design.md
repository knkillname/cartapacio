# Design

## Context

`scanDirectory` loops directories and calls `markdownFiles.findIndex` over the same file list, and sorts `subpages` at every recursion plus the root. `NodeFileWatcher` walks the tree in `initialKnown` and again in `attachTree`, creating per-directory `fs.watch` instances.

## Goals / Non-Goals

**Goals:**
- O(entries) per directory matching, single deterministic sort per level, cancellable traversal.
- One discovery walk and fewer OS watchers with identical coalesced event behavior.
- Preserve all security/ignore/ordering guarantees.

**Non-Goals:**
- No new watch backend dependency or change to watcher port contract.
- No change to page identity/title/bundle rules.

## Decisions

Build a per-directory `Map` from file name/stem to markdown entry before recursing; collect directories/files in one pass, sort once after children are assembled. Watcher setup combines directory enumeration with known-file collection in one DFS and uses `fs.watch({recursive:true})` where supported, falling back to per-directory watchers only when recursive watching is unavailable; overflow remains handled by coalesced reconcile.

```mermaid
flowchart LR
  A[scanDirectory] --> B[Read entries once]
  B --> C[Map stem -> markdown entry]
  B --> D[Recurse directories]
  C --> E[O(1) folder-content pairing]
  D --> E
  E --> F[Sort once per tree level]
```

```mermaid
classDiagram
  class NotebookScanner {
    +scanNotebook()
    -matchDirectoryContent(entries)
  }
  class NodeFileWatcher {
    +watch(workspace)
    -walkAndAttach(root)
  }
  NotebookScanner --> ScanMetadataCache : optional
  NodeFileWatcher --> FSWatcher : recursive or fallback
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `scanNotebook` builds the deterministic page hierarchy; `NodeFileWatcher` normalizes/debounces OS events. Shared path filtering helpers stay pure; scanning does not own watch lifecycle.
- **Open/Closed (OCP):** per-directory matching uses a `Map` inside the existing scanner; watcher backend selection (recursive vs per-directory fallback) is isolated so platform support changes do not affect event batching or consumers.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** `FileWatcher` port remains unchanged; `ScanMetadataCache` remains optional. The watcher exposes only existing subscribe/suppress semantics.
- **Dependency Inversion (DIP):** core scan depends on `StorageAdapter`; host watcher depends on Node fs but only through its adapter; tests can inject watch implementation/errors.
- **KISS:** one discovery pass, one sort per tree level, one directory-entry map; avoid a new parallel traversal engine until measurements justify it. Recursive watch is used only when available, with the existing per-directory path as fallback.
- **DRY:** share one directory-entry/child path enumerator between scan discovery and watcher fallback where practical, and reuse existing hidden/symlink/ignore predicates and `WatchRecovery` debounce pipeline rather than adding a second reconciliation scheduler.
- **Design adjustment:** watcher initial known-file collection and fallback attachment are one DFS; scan sorting happens once bottom-up after child assembly.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `cb4dc05`): `scanNotebook` 81.31 ms → 71.53 ms (1.14×) and watcher setup 2.74 ms → 2.08 ms (1.32×), with identical 8 top-level / 391 flattened pages. The scan improvement comes from per-directory stem maps and shallow bottom-up sorting; watcher setup performs one discovery traversal and creates one recursive watcher when supported.
