# 🕸️ Link graph internals

:::{admonition} ⚡ TL;DR
`cartapacio.domain.links.graph.LinkGraph` scans each supported page with the
existing Markdown scanner and resolver. It stores backlinks, wanted paths, and
orphan status. The window builds it once per vault scan and updates it on
autosave.
:::

## 🧱 Module layout

| Piece | Responsibility |
| --- | --- |
| `Backlink` | Source page, link text, source line, and line number |
| `WantedPage` | Missing normalized path and its source pages |
| `LinkGraph` | Build, query, and update the graph |
| `BacklinksDialog` | Show backlinks and open a source page |

The graph is GTK-free. Only the dialog imports GTK.

## 🔗 What becomes a graph link

A graph link is a Markdown or raw HTML link occurrence whose target resolves to
another page or to a missing internal path. The graph ignores:

- images,
- external destinations,
- assets and directories,
- self-links, and
- unused reference definitions.

`LinkGraph` keeps the first link from a source page to each target so the
**What Links Here** list names each source page once. Reference definitions use
their label as link text; raw HTML anchors fall back to the destination.

## 🔄 Refresh strategy

`set_vault()` builds the graph after scanning the vault tree, so no extra
filesystem pass is needed. `update_page(page)` removes that page's previous
records and re-adds its current ones. Autosave calls it after the page is written
to disk.

Rename, move, delete, and external filesystem changes already rebuild the vault
tree, so they also rebuild the graph. That prevents stale backlinks after a
structural change.

## 🧪 Debug output

```console
hatch run python -m cartapacio.debug graph --vault PATH
```

The output has three sections in a fixed order:

1. `Backlinks` — target, source, link text, line, and context.
2. `Wanted` — missing path and its source pages.
3. `Orphaned` — pages with no inbound links.

Everything is sorted by slug or normalized path for stable golden tests.

## 🧪 Tests

```console
hatch test -- tests/unit/test_link_graph.py tests/integration/test_debug_graph.py
```

The 5,000-page performance budget also builds the graph in
`tests/performance/test_budgets.py`.
