# Design

## Context

Search is ephemeral and reads only already-scanned marker-valid pages (so ignored/hidden/symlink/unmanaged entries are excluded upstream). Results stream in batches of 24 pages, sorted within each batch, with a final completion flag; cancelled searches emit nothing further. The persistent index lives in app cache and is never authoritative.

## Decisions

- Port folding map and sequential char matching exactly (substring first; approximate word matching for tokens length 4–7 with edit distance 1, >7 with distance 2; shorter tokens exact only). OSA edit distance includes adjacent transposition.
- Title ranking compacts whitespace: TitleExact (compact title == compact query), TitlePrefix (starts with), TitleSubstring (all tokens in title), Body (exact body match), Approximate (any approximate match). Compare rank, normalized title, exact title, base path.
- Snippets use original body char offsets around the earliest body match, flatten whitespace to single spaces, trim, and add ellipses when truncated (40 chars before, 80 after).
- Index snapshot: `{version:1, workspaceKey, generatedAt, pages:[{basePath, contentPath, pending, title, size, mtimeMs, contentHash, normalizedText}]}`. Serialization is JSON text; parser rejects unknown version/malformed shape. Reuse requires matching base path, size, mtimeMs, and content hash when available; callers rebuild when missing/corrupt.
- Job registry tracks monotonically increasing request ids and cancellation flags; stale/unknown ids are ignored by completion checks.

## Diagram

```mermaid
classDiagram
    class SearchEngine {
      +searchBatches()
      +compareSearchResults()
      +snippetAround()
    }
    class Normalizer {
      +normalizeText()
    }
    class IndexSnapshot {
      +version
      +workspaceKey
      +pages
      +parse()
      +serialize()
    }
    class JobRegistry {
      +create()
      +cancel()
      +isActive()
    }
    SearchEngine --> Normalizer
    SearchEngine --> StorageAdapter
    IndexSnapshot --> SearchEngine : feeds cached normalized text
    JobRegistry --> SearchEngine : requestId/cancel
```

Pure search/index/job modules depend only on core ports and run unchanged in Electron utilityProcess, Web Workers, or tests (SRP/DIP/KISS).

## Risks

- Approximate matching thresholds are locked by unit tests for short/long tokens and transpositions.
- Index stores normalized text in app cache (outside notebooks); cache is disposable and clearable, with no privacy/network exposure.
