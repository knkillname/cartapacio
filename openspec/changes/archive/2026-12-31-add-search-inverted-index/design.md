# Design

## Context

`searchBatches` loads every page through `loadSearchDocument`, calls `normalizeText` on full bodies, spreads them into code-point arrays, and scans every body per token. The persisted `IndexSnapshot.normalizedText` is populated by reconcile but unused by search.

## Goals / Non-Goals

**Goals:**
- Reuse normalized text from reconcile/index snapshot; avoid per-query disk reads and full normalization.
- Maintain token postings and title tokens; support prefix/substring/tolerant queries with bounded candidate sets.
- Preserve exact user-visible ranking, snippet, exclusion, and cancellation contracts.

**Non-Goals:**
- No remote index service, no search syntax expansion, no changes to note content or notebook-local files.
- No requirement to persist a second cache file; search index may be in-memory derived from the disposable snapshot.

## Decisions

`SearchIndex` tokenizes each page into normalized title/body word postings (`Map<word, Set<basePath>>`) and caches sorted vocabulary lazily. Exact/prefix/substring token candidates union postings for vocabulary words containing the token; fuzzy candidates evaluate the existing OSA edit-distance rule over vocabulary words filtered by length distance, then verify only intersected candidate pages with pre-normalized metadata so ranking, positions, snippets, and exclusions stay byte-for-byte compatible. Pending-title matches need no body reads; snippets load the original body lazily only for matched pages whose position is needed and cache it on the entry. `SearchIndex.fromSnapshot` builds from the disposable persisted `IndexedSnapshot`; `replacePage`/`removePage` update postings incrementally, service saves update the workspace snapshot immediately, and search jobs consume that snapshot instead of scanning/normalizing disk bodies. Cancellation and incremental page batches use the existing options/generation contract; non-alphanumeric/punctuation query tokens fall back to full candidate matching for parity.

```mermaid
flowchart LR
  A[Reconcile changed pages] --> B[Update token postings]
  B --> C[Query tokens]
  C --> D[Exact posting lookup]
  C --> E[Prefix/substring vocabulary lookup]
  C --> F[Bounded fuzzy candidates]
  D --> G[Rank, snippet, emit batches]
  E --> G
  F --> G
```

```mermaid
classDiagram
  class SearchIndex {
    +postings: Map~string,Posting[]~
    +vocabulary: string[]
    +replacePage(page)
    +removePage(base)
    +search(tokens, generation)
  }
  class SearchJob {
    +searchBatches(query, generation)
  }
  class Ranker {
    +rank(matches)
    +snippet(body, position)
  }
  SearchJob --> SearchIndex : query
  SearchIndex --> Ranker : ranked candidates
```
## SOLID, KISS, and DRY analysis

- **Single Responsibility (SRP):** `Tokenizer` converts normalized text into tokens, `SearchIndex` owns postings/vocabulary and incremental page replacement, `SearchRanker` owns ranking/snippet policy, and the search job owns batching/cancellation. The query path does not own normalization or page lifecycle.
- **Open/Closed (OCP):** matching strategies (exact posting, prefix/substring vocabulary, bounded fuzzy vocabulary) plug into one candidate/ranker pipeline; adding another tolerant strategy does not change index storage or IPC batching.
- **Liskov Substitution / Interface Segregation (LSP/ISP):** the index exposes only `replacePage`, `removePage`, and query iteration, while the job only needs a read-only query view. In-memory and future worker-backed indexes satisfy the same minimal search-index contract.
- **Dependency Inversion (DIP):** core search depends on normalized page documents and tokenization helpers, not Electron storage paths or Vue state; the host supplies indexed pages from the shared workspace index.
- **KISS:** derive postings from the existing disposable `IndexSnapshot.normalizedText` instead of adding a second persistent cache file; keep one tokenizer and one ranking pipeline. Cap fuzzy candidate vocabulary expansion to preserve interactive latency.
- **DRY:** reuse `normalizeText` and the shared page-indexing helper from reconcile/WorkspaceIndex; do not re-read or re-normalize note bodies in search. Snippet extraction reuses existing `snippetAround` with offsets rather than maintaining a duplicate formatter.
- **Design adjustment:** removed the initial idea of recomputing normalized bodies inside search; `SearchIndex` is built lazily from cached indexed pages and updated incrementally by the same mutation hooks as the link graph/task cache.

## Benchmark evidence

Don Quijote corpus (`npm run bench:don-quijote:compare -- HEAD`, baseline `4bfc085`): `searchFinal` 1279.6 ms → 334.6 ms (3.82×; 236 identical results) and `service.startSearch` 1200.3 ms → 281.5 ms (4.26×; 226 identical results).
