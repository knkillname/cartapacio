# Proposal

## Why

Pages can carry only the required header fields plus `toc`. Readers and search
cannot use a description, categories, tags, aliases, or a redirect, and there is
no read-only place that summarizes a page. Adding validated optional metadata
keeps the existing schema and the raw header intact.

## What Changes

- Add a metadata registry for `description`, `categories`, `tags`, `aliases`,
  `toc`, and `redirect`.
- Validate each optional field and record non-fatal diagnostics.
- Preserve unknown keys and the exact raw front-matter block.
- Add a read-only **Page Information** dialog with title, created and modified
  times, word count, headings, description, categories, tags, aliases, redirect,
  link counts, and metadata warnings.
- Include metadata text in the search index.
- Keep schema version 1 compatible.

## Capabilities

### New Capabilities

- `page-metadata`: Optional field registry, validation, diagnostics, search
  integration, and the read-only Page Information surface.

### Modified Capabilities

- `page-format`: The page header now reads the optional metadata fields and
  exposes non-fatal diagnostics while keeping the required fields unchanged.

## Impact

- `src/cartapacio/domain/pages/metadata.py`: registry, values, diagnostics.
- `src/cartapacio/domain/pages/outline.py`: title, headings, and word count.
- `src/cartapacio/pageinfodialog.py`: read-only Page Information dialog.
- `src/cartapacio/domain/pages/header.py`: parse and expose metadata.
- `src/cartapacio/infrastructure/sqlite/search.py`: index metadata text.
- `src/cartapacio/domain/links/graph.py`: inbound and outbound counts.
- `src/cartapacio/window.py`: page action and dialog.
- Tests and documentation.
- No new dependency and no schema change.
