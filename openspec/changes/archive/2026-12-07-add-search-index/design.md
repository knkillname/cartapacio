# Design

## Context

See `proposal.md`. The vault scanner already produces `Page` objects whose body
excludes front matter. This change adds a disposable cache over those pages.

## Goals / Non-Goals

- **Goals:** index, remove, rebuild, query, deterministic results, XDG cache,
  and a debug command.
- **Non-Goals:** search UI (Change 23), incremental file-watcher wiring
  (Change 15), ranking tuning, and indexing ignored files or assets.

## Decisions

### 1. Port and result value

`cartapacio/domain/search_index.py` defines `SearchResult` (`slug`, `title`,
`snippet`, `rank`) and the `SearchIndex` protocol with `index`, `remove`,
`rebuild`, and `query`. It is GTK-free and filesystem-free.

### 2. SQLite FTS5 with an unindexed slug

The adapter creates:

```sql
CREATE VIRTUAL TABLE IF NOT EXISTS pages USING fts5(
  slug UNINDEXED,
  title,
  body,
  tokenize = 'unicode61'
);
```

`index` deletes the row for the slug and inserts the new one.
`rebuild` deletes all rows and inserts every supplied page in one transaction.
`remove` deletes by slug. Front matter never enters the body because `Page.body`
already starts after the closing fence.

### 3. Query sanitizing and snippets

The query is split into word terms. Each term is quoted and given a prefix
marker, joined with `AND`. An empty term list returns no results. Results use
`snippet(pages, 2, '', '', '…', 16)` and `bm25(pages)`; ordering is rank then
slug.

### 4. Cache path

The default path is
`$XDG_CACHE_HOME/cartapacio/search/<sha256(vault-root)[:16]>.sqlite3`, falling
back to `~/.cache`. The resolved vault root is hashed so two folders never share
a database. Tests inject an explicit cache directory.

### 5. Debug command rebuilds then queries

`search --vault PATH --query TEXT` scans the vault, rebuilds the index, and
prints `slug: title` followed by an indented snippet for each result. Rebuilding
first makes the command deterministic and proves the index is disposable.

## Risks / Trade-offs

- **Full rebuild per debug invocation** → Correct and simple; production
  consumers use `index`/`remove` incrementally.
- **FTS query syntax is sanitized** → Users cannot use advanced operators, but
  malformed input cannot raise SQL errors.
- **Cache key is path-based** → Moving a vault creates a new cache; the old file
  is harmless and can be pruned later.
- **Snippets are plain text** → Highlighting can be added in the search UI.

## Migration Plan

No data migration. The cache is created on first use and can be deleted safely.
