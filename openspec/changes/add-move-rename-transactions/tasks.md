# Tasks

## 1. Repository primitives

- [x] 1.1 Add `move_namespace` and `move_section` to the repository port and filesystem adapter; verify page-only, namespace-only, collision, missing-source, and rollback cases.
- [x] 1.2 Add namespace and section move tests; verify files, assets, and directories relocate without merging namespaces.

## 2. Page display rename

- [x] 2.1 Add `Page.rename_display`; verify it replaces the first H1, preserves line endings, and leaves a body without an H1 unchanged.

## 3. Operation services

- [x] 3.1 Add `RenamePage` and `MovePage`; verify namespace moves, H1 behavior, link rewriting, summaries, missing sources/parents, and collisions.
- [x] 3.2 Add `RenameSection` and `MoveSection`; verify directory moves, H1 preservation, link rewriting, summaries, missing sources/parents, and collisions.
- [x] 3.3 Add rollback on link-write failure for page and section moves; verify files and links return to their original state.

## 4. Integration verification

- [x] 4.1 Update the GTK-free import boundary test and verify the application modules import without `gi`.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes with full coverage of the new modules.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
