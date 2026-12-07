# Proposal

## Why

The reader needs fast, rebuildable global search over page titles and bodies.
Markdown remains the source of truth; the index is disposable cache data that
can be rebuilt at any time without touching the vault.

## What Changes

- Add a `SearchIndex` port with index, remove, rebuild, and query operations.
- Add a SQLite FTS5 adapter in the XDG cache, keyed by the Wiki Folder path.
- Index the page slug and display title, plus the body without front matter.
- Return page slug, title, snippet, and rank, ordered by relevance.
- Add `search --vault PATH --query TEXT` to `cartapacio.debug`.
- Cover incremental indexing primitives and full rebuilds.

## Capabilities

### New Capabilities

- `search`: rebuildable full-text indexing and querying of page titles and
  bodies without modifying the vault.

### Modified Capabilities

None.

## Impact

- New domain search port and result value object.
- New SQLite infrastructure adapter using the Python standard library.
- New debug subcommand and tests.
- No new runtime dependency.
- No GTK dependency in the domain or adapter.
