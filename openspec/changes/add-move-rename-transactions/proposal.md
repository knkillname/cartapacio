# Proposal

## Why

The repository can move a page file or a section directory, but a real rename
or move also changes descendants, rewrites links, updates the page H1 where
appropriate, and must leave the vault untouched when anything fails. These
operations are the foundation for the rename, move, and delete UI.

## What Changes

- Add `RenamePage`, `MovePage`, `RenameSection`, and `MoveSection` application
  services.
- Move a page file together with its same-named namespace and all descendants.
- Move a section directory and every descendant page and asset.
- Rewrite inbound, outbound, relative, root, page, image, and directory links
  through the existing rewriter.
- Refuse collisions without changing the filesystem.
- Roll back moved files and rewritten documents when a write fails.
- Preserve page `created` timestamps and leave section page H1s unchanged.
- Return an `OperationSummary` with pages moved, files moved, links updated,
  and unmanaged HTML links.
- Extend the repository with namespace-move and section-move primitives.

## Capabilities

### New Capabilities

- `vault-operations`: transactional page and section rename and move behavior,
  including collision refusal, link updates, rollback, and summaries.

### Modified Capabilities

- `vault-repository`: add namespace and section move primitives with collision
  refusal and local rollback.

## Impact

- New `cartapacio.application.vault_operations` module.
- New repository port methods and filesystem implementations.
- `Page` gains a display-rename operation for the first H1.
- New integration tests for each operation and rollback path.
- No GTK dependency in the application services.
