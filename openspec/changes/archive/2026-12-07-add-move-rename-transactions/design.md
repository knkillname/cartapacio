# Design

## Context

See `proposal.md`. The repository has file-level page moves, the link rewriter
rewrites mapped destinations, and the vault scanner provides the old tree. The
operation layer composes them and owns rollback.

## Goals / Non-Goals

- **Goals:** page and section rename/move, namespace relocation, H1 update on
  page rename, link updates, collision refusal, rollback, and summaries.
- **Non-Goals:** delete, attachments, undo UI, progress reporting, and watcher
  integration.

## Decisions

### 1. Repository primitives move directories

`PageRepository` gains `move_namespace(source, destination)` and
`move_section(source, destination)`. `move_namespace` moves the directory
first, then the page file, so a page-file failure can restore the directory. It
refuses any destination file or directory before changing anything.

### 2. Operations compose scan, map, move, rewrite, rollback

`_OperationEngine` scans the old tree, builds a `LinkTargetMap`, moves the
filesystem entries, rewrites every page, and writes only documents that changed.
It snapshots each original document before its write so a failure can restore
both files and links.

### 3. Target maps cover pages, assets, and directories

- Page rename/move maps the page slug and every descendant slug.
- Section rename/move maps every page below the source prefix.
- Assets and directories are mapped by path prefix, including the source
  directory itself.

### 4. H1 changes only on page rename

`Page.rename_display(name)` replaces the first ATX H1 while preserving line
endings. Page moves and section operations leave H1s alone.

### 5. Summary and failures

`OperationSummary` reports pages moved, files moved, links updated, and
unmanaged HTML links. Missing sources, missing parents, and collisions raise
before any mutation. Any failure after mutation reverses the move and restores
snapshots, then re-raises the original error.

## Risks / Trade-offs

- **Whole-vault rewrite pass** → Simple and correct; only changed documents are
  written. Larger vaults will need affected-page discovery later.
- **Snapshot rollback is best-effort** → A failing rollback cannot always be
  repaired, but the original error is preserved and the operation is local.
- **Section move does not move a same-named page file** → Sections are
  directories; page namespaces use the page operation.

## Migration Plan

No data migration. Additive services and repository methods.
