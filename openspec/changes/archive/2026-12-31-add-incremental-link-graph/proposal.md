# Proposal

## Why

Properties/Page Information currently rereads and fully parses every note and classifies every link whenever it is opened (measured ~3.2 s on a 14 MB benchmark notebook), while link rewriting scans all notes for every rename/move.

## What Changes

- Maintain an incremental page link graph and tag index per open workspace: target-to-backlink adjacency, source-to-outgoing destinations, and tag-to-pages membership.
- Rebuild or update graph edges/tag entries incrementally on reconcile, save, rename, move, delete, and external changes; keep the graph disposable and outside notebooks.
- Use the graph for `What Links Here`, `See Also`, `Related Pages`, and rename/move/resource link rewrite candidate selection; memoize link classification and symlink checks.
- Preserve all existing relative-link rules, ignored/hidden/symlink rejection, duplicate suppression, ordering, and malformed-note behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `page-information`: add indexed backlinks/outgoing/tag lookup behavior and invalidation rules for mutations and external changes.
- `notebook-performance`: add maintained adjacency requirements for link rewrite candidate selection.

## Impact

- Core: new link graph/index structures and integration in `page-info.ts`, `links/rewrite.ts`, `page-info`/Properties callers.
- Host: workspace index lifecycle, invalidation on watcher/save/mutations, optional background rebuild.
- Tests/benchmarks: graph construction/update correctness, malformed/ignored/symlink cases, Properties/rewrite timings on the Don Quijote benchmark notebook.
- No change to note storage formats, link syntax, or external anchor semantics.
