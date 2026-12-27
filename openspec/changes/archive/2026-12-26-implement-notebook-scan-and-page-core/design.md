# Design

## Context

Page identity is keyed by notebook-relative base path, not metadata title. A page `X` owns `X.md` plus `X/`; intermediate dirs with descendant pages are pending pages; asset-only folders are transparent inside bundles and unmanaged at root. All file IO in core goes through `StorageAdapter`; path adapters enforce platform safety.

## Decisions

- Port slugify/split/unnamed/pageDisplayTitle and deterministic ordering exactly from the reference. ASCII case-insensitive sort with exact-name and base-path tiebreaks.
- `scanNotebook(storage, ignoredFolders, options)` recursively lists directories through the adapter, skips hidden names/symlinks/ignored folders, reads only header prefixes (64 KiB cap via `inspectNoteHeader`), builds bundle/pending trees bottom-up, and checks cancellation between entries. Optional metadata cache can be injected.
- Management operations plan and execute through storage adapter primitives: exclusive first writes, atomic overwrites, rename/remove/copy, existence checks on both content file and folder before collisions. Link rewriting is applied by the later links change through an injected callback or post-move pass; operations return old/new base paths and remap open-page paths.
- Delete returns an exact snapshot (`contentBytes`, parent-first directories, all file bytes) after checking no unsupported symlinks; restore requires every target free before writing.
- Journal paths use zero-padded `folder/YYYY/MM/YYYY-MM-DD.md`, date title, body H1, optional template; calendar grid begins Monday. Initial-page plan checks configured page (content marker or pending dir), namesake exact/slug, blocks malformed namesake collisions, and creates namesake with template when needed.

## Diagram

```mermaid
classDiagram
    class StorageAdapter {
      <<port>>
    }
    class Scanner {
      +scanNotebook()
      +initialPageBase()
      +notePaths()
    }
    class PageOps {
      +createNote()
      +createUntitled()
      +renamePage()
      +movePage()
      +deletePage()
      +restoreDeletedPage()
    }
    class Journal {
      +journalRelativePath()
      +openJournalNote()
      +monthGrid()
      +entryDays()
    }
    class InitialPage {
      +planInitialPage()
    }
    Scanner --> StorageAdapter
    PageOps --> StorageAdapter
    Journal --> StorageAdapter
    InitialPage --> Scanner
```

All notebook domain logic depends on the single StorageAdapter abstraction and pure helpers, keeping it portable and deterministic (DIP/SRP/DRY).

## Risks

- Rename/move link rewriting is integrated in OS-14; until then operations expose affected base paths for rewrites.
- Non-UTF-8 filenames are adapter concerns; core RelPath assumes UTF-8 paths like the renderer.
