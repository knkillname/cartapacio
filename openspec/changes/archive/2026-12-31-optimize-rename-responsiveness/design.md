# Design

## Context

Profiling the user's notebook (`/home/mario/mnt/cripta/Cartapacio`, 1,605 files, 390 Markdown notes, 7.8 MB Markdown, largest note 6.2 MB with zero `](` occurrences):

- `scanNotebook`: ~400 ms cold
- `rewriteLinks`: ~5,961 ms, dominated by `parseMarkdown` over every note (3.8 s on the 6.2 MB note alone)
- `reconcileNotebook`: ~1,324 ms because every refresh reloads and normalizes all bodies and hashes all files

The current implementation is correct but the main-process event loop blocks long enough for GNOME to flag the window as unresponsive.

## Goals / Non-Goals

**Goals:**
- Avoid parsing notes that cannot contain rewritable inline link/image destinations for the old path.
- Reuse previous index entries for stat-identical unchanged files during reconcile.
- Share in-memory scan metadata cache per workspace across mutation rewrites and reconcile.
- Preserve byte-exact link rewriting, ignored-path filtering, collision handling, and existing mutation behavior.

**Non-Goals:**
- No change to link rewrite semantics, archive format, save conflict handling, or note format.
- No moving all mutations off the main process in this change; the target is eliminating the dominant blocking work first.
- No changes to search index schema or persistence location.

## Decisions

### Cheap candidate prefilter before Markdown parsing

In `rewriteMatching`, after reading raw text, skip when the note lacks `](` (the only syntax `destinationRewrites` currently rewrites) or when lowercase text lacks every raw/URL-encoded form of the old leaf filename. Any changed destination must include that leaf, while moved-bundle internal relative links that remain unchanged are naturally skipped. This is O(bytes) string scanning instead of full Markdown AST parsing.

### Incremental reconcile from previous disposable index

`reconcileNotebook` builds a map from the previous index by base path. For each content page, it stats the file and reuses the previous `IndexedPage` when `pending` is false and `size`/`mtimeMs` match, updating only the derived title if needed. Otherwise it reads, validates, hashes, and normalizes just that changed/renamed/new file. Pending pages and malformed/unreadable files retain current skip semantics.

### Per-workspace stat-keyed scan metadata cache

Add `createScanMetadataCache()` in the Electronics host and store it on `ActiveWorkspace`. Pass `{ cache: ws.scanCache }` to `reconcileNotebook` and to `rewriteLinks`/`rewriteAssetLinks`. Cache entries are keyed by relative path and reused only when size and mtime match; no files are written.

```mermaid
flowchart LR
  A[Rename/move mutation] --> B[renamePage/resource]
  B --> C[rewriteLinks with scan cache]
  C --> D{"Inline link and old leaf present?"}
  D -->|no| E[skip parse]
  D -->|yes| F[parse + byte-exact rewrite]
  E --> G[reconcile with previous index]
  F --> G
  G --> H{stat size+mtime unchanged?}
  H -->|yes| I[reuse indexed entry]
  H -->|no| J[read/hash/normalize changed file]
  I --> K[snapshot + save index]
  J --> K
```

```mermaid
classDiagram
  class ActiveWorkspace {
    +storage
    +pages
    +index
    +scanCache
  }
  class ScanMetadataCache {
    +get(path,size,mtimeMs)
    +set(path,size,mtimeMs,isNote)
  }
  class Reconcile {
    +reconcileNotebook(storage,key,ignored,previous,now,options)
  }
  class LinkRewrite {
    +rewriteLinks(storage,oldBase,newBase,now,ignored,scanOptions)
    +rewriteAssetLinks(storage,oldAssetRel,newAssetRel,now,ignored,scanOptions)
  }
  ActiveWorkspace --> ScanMetadataCache
  Reconcile --> ScanMetadataCache : scan options
  LinkRewrite --> ScanMetadataCache : scan options
  Reconcile --> ActiveWorkspace : previous index reuse
```

## Risks / Trade-offs

- [Stat-only index reuse could miss a same-size/same-mtime external edit] → This is the existing disposable-index contract keyed by stat; changed files normally change mtime, and explicit save/finalization still uses content hashes and baselines; tests cover external changes/renames/deletes.
- [Needle prefilter could miss an encoded or relative destination] → Include raw, `encodeURIComponent`, and `encodeURI` leaf forms; rewrite logic itself is unchanged for candidates, and existing link rewrite tests cover relative/encoded links.
- [Cache memory grows with notebook files] → Cache is per open workspace and bounded by scanned Markdown files; dispose with workspace.
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** candidate filtering belongs to `rewriteMatching`, stat cache lookup belongs to `ScanMetadataCache`, and reconciliation belongs to `reconcileNotebook`/`reconcileIndex`; the UI and IPC layers stay unchanged. However, the first draft duplicated page read/parse/normalize logic between reconcile and search loading; the adjusted design extracts a shared `readIndexedPage` helper so reconcile and search have one indexing path.
- **Open/Closed (OCP):** `rewriteMatching` keeps a replacement callback and gains optional scan options, so page and asset rewrites share one algorithm without branching by resource type. `ScanOptions.cache` is additive and existing callers continue working without a flag matrix.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** `ScanMetadataCache` remains a two-method interface (`get`/`set`) and is passed only where scans need it; `StorageAdapter` is not widened with cache concerns. Folder and archive adapters retain their existing storage semantics, with the cache as an optional collaborator.
- **Dependency Inversion (DIP):** core reconciliation and rewrite logic depend on the storage port and cache interface, while Electron supplies the in-memory cache implementation; no `node:*` imports enter core.
- **KISS:** the prefilter is a constant-time string probe (`](` plus raw/encoded old leaf) used only to skip impossible candidates; it does not attempt to replace Markdown parsing for candidate notes. Reconcile reuse is a single map lookup plus stat comparison.
- **DRY:** both rewrite entry points delegate to `rewriteMatching`; both scan consumers share `scanNotebook` options; page title derivation and normalization are centralized rather than reimplemented in reconcile.
- **Design adjustment:** added a shared page-indexing helper requirement between reconcile and search, and kept the reverse link graph out of this change so OS-78 can replace the candidate scan without rewriting the prefilter contract.
