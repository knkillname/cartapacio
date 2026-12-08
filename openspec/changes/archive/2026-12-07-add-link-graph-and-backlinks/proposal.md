# Proposal

## Why

Cartapacio can resolve individual links but has no vault-wide view of them.
Readers cannot see which pages point at the page they are reading, which links
lead nowhere, or which pages nothing points to. The same scan already happens on
open, so the graph can be built without a second pass over the filesystem.

## What Changes

- Build a deterministic link graph while a Wiki Folder is scanned.
- Record link text and a short source line for each inbound link.
- Add a **What Links Here** dialog with source page, link text, and context.
- Add wanted-page and orphaned-page indexes.
- Update the graph incrementally on autosave and rebuild it for structural
  changes such as rename, move, delete, and external edits.
- Add a `cartapacio.debug graph` subcommand with deterministic output.
- Keep graph construction inside the existing 5,000-page performance budget.

## Capabilities

### New Capabilities

- `link-graph`: Backlinks with context, wanted pages, orphaned pages, refresh
  behavior, deterministic debug output, and performance.

### Modified Capabilities

- `markdown-links`: Link occurrences now carry the rendered link text so the
  graph can show readable backlink labels.

## Impact

- `src/cartapacio/domain/links/graph.py`: graph model and incremental updates.
- `src/cartapacio/domain/links/scanner.py` and the Markdown scanner: link text.
- `src/cartapacio/backlinksdialog.py`: the **What Links Here** surface.
- `src/cartapacio/window.py`: graph state, page menu action, autosave refresh.
- `src/cartapacio/debug.py`: the `graph` subcommand.
- Tests and documentation.
- No new dependency.
