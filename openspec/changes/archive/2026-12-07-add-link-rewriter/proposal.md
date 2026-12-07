# Proposal

## Why

Renaming or moving a page or section must update links that pointed at the old
location while leaving every other byte untouched. The scanner and resolver now
supply spans and targets; this change turns them into a byte-exact rewrite
operation.

## What Changes

- Add `LinkTargetMap` for old-to-new page, asset, and directory paths.
- Add `LinkRewriter` that scans one page document, resolves each managed link
  against the old vault index, and rewrites only destinations whose targets
  moved.
- Preserve relative-versus-root style, fragments, queries, titles, link text,
  angle brackets, and line endings.
- Rewrite page, image, and reference-definition destinations.
- Leave broken and unmapped links untouched and report raw HTML as unmanaged.
- Support a source page that also moves, computing new relative destinations
  from its new location.
- Add golden tests over the `links` fixture.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `markdown-links`: add byte-exact destination rewriting, target mapping, style
  preservation, and unmanaged HTML reporting.

## Impact

- New domain rewriter and rewrite-report value objects.
- Uses the existing scanner, resolver, and vault index.
- New domain and golden tests.
- No GTK dependency and no filesystem access in the rewriter.
