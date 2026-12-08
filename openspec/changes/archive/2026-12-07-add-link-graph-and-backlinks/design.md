# Design

## Context

See `proposal.md`. `FileSystemPageRepository.scan()` already reads every page, and
`SourceSpanLinkScanner` plus `LinkResolver` already classify destinations for the
rename rewriter and the debug CLI. The window keeps the scanned tree long enough
to build its sidebar, then discards it.

## Goals / Non-Goals

**Goals:**

- One graph build per vault scan, reusing the existing scanner and resolver.
- Readable backlinks with source, link text, and context.
- Deterministic wanted and orphaned indexes.
- Cheap incremental refresh for autosave.
- No new dependency and no new Markdown syntax.

**Non-Goals:**

- Graph visualization.
- Link suggestions or automatic link repair.
- Cross-vault links.
- Showing ignored files as graph nodes.

## Decisions

### 1. A GTK-free `LinkGraph` domain model

`LinkGraph` lives in `cartapacio.domain.links.graph` and depends only on the vault
tree, the scanner protocol, and the resolver. It stores:

- `outgoing`: link records per source page.
- `backlinks`: inbound records per target page.
- `wanted`: missing internal paths with their source pages.
- `pages`: every supported page slug.

`backlinks(slug)` excludes self-links. `orphaned_pages()` returns pages with no
inbound records, also excluding self-links. All results are sorted by slug or
path so the debug CLI and tests are stable.

### 2. Link text and context

`LinkOccurrence` gains an optional `text`. Inline links use the bracket text,
reference definitions use the normalized label, and unmanaged HTML anchors use
their inner text when a simple match is available. The graph falls back to the
destination when no text exists.

Context is the trimmed source line that contains the occurrence, with runs of
whitespace collapsed and a length cap. It is computed during the build so the UI
never needs the page source.

### 3. Graph lifecycle in the window

`set_vault()` builds the graph right after `_build_sidebar_model(tree)`. Autosave
calls `LinkGraph.update_page(node.page)`, which removes that page's previous
records and re-adds its current ones. Rename, move, delete, and external changes
already rebuild through `set_vault()` or `_refresh_tree_preserving()`.

### 4. What Links Here dialog

A small `BacklinksDialog` receives the page title, the backlink tuple, and an
open callback. Rows are `Adw.ActionRow` widgets with the source page as the title
and the link text plus context as the subtitle. The dialog uses an explicit empty
state. Selecting a row closes the dialog and navigates to the source page.

### 5. Deterministic debug output

`cartapacio.debug graph --vault PATH` prints three sections in a fixed order:
`Backlinks`, `Wanted`, and `Orphaned`. Each line uses the slug or normalized path
and a stable sort key. This is the contract used by the integration test.

## Risks / Trade-offs

- [A large vault adds work to scanning] → One extra scan per page body with the
  existing scanner; the graph build stays inside the scan budget and is covered
  by a performance test.
- [Stale entries after an edit] → Incremental update on autosave and full rebuild
  for structural changes.
- [Link text is missing for some forms] → Fall back to the destination; the graph
  still works for HTML links and image-free references.
- [Wanted pages from case-only differences] → Normalize through the existing
  resolver path so the index matches link resolution.
