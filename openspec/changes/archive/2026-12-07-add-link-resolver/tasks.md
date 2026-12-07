# Tasks

## 1. Vault traversal and namespace awareness

- [x] 1.1 Add `has_namespace` to `VaultPageEntry` and set it during scanning; verify the basic fixture reports `w` as a namespace and `Home` as not.
- [x] 1.2 Add ordered page traversal to sections, page entries, and the tree; verify namespace pages and nested section pages are all yielded once.

## 2. Resolver domain

- [x] 2.1 Add `LinkTarget`, `LinkTargetKind`, `LinkProblem`, `VaultIndex`, and `LinkResolver`; verify relative, root, page, asset, and directory targets.
- [x] 2.2 Add external detection for schemes and protocol-relative URLs; verify HTTPS, mailto, data, and `//` destinations are external.
- [x] 2.3 Add path normalization, percent-decoding, and escape rejection; verify `.`, `..`, encoded paths, and escapes.
- [x] 2.4 Add fragment and query preservation; verify they stay separate from the classified path.

## 3. Debug links command

- [x] 3.1 Add `links --vault PATH` to `cartapacio.debug`; verify it prints pages, resolved managed links, unmanaged HTML, and broken links deterministically.
- [x] 3.2 Add CLI tests over the links fixture; verify relative and root links resolve to the same page and the output order is stable.

## 4. Integration verification

- [x] 4.1 Update the GTK-free import boundary test and verify the resolver modules import without `gi`.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes with full coverage of the new modules.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
