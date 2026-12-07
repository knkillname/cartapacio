# Proposal

## Why

Cartapacio can classify, read, create, and serialize a single page, but it
cannot yet turn a Wiki Folder on disk into the page, section, and asset tree
that the reader needs. The next layer must list a vault, read and write pages,
and report files that cannot be pages, so later changes can build navigation,
search, and operations on a stable repository contract.

## What Changes

- Add a `PageRepository` port with the complete primitive surface: scan the
  vault tree, read a page, write a page, move a page file, and delete a page
  file.
- Add a `FileSystemPageRepository` adapter that walks a vault recursively,
  skips hidden entries and symlinks, pairs a directory with a sibling page to
  form a page namespace, and collects assets instead of classifying them as
  pages.
- Add vault tree value objects for sections, pages, assets, and ignored files.
  Every ignored file carries the typed reason already produced by the page
  predicate, plus a scanner-level reason for unreadable or non-UTF-8 files.
- Sort child sections before child pages with locale-aware, case-insensitive
  collation and a deterministic tie-break.
- Report case-insensitive page collisions without dropping either page; the
  collision policy for rename and move stays in the later transaction change.
- Introduce `cartapacio.debug scan --vault PATH`, sharing the repository with
  the tests and printing a deterministic tree plus the ignored report.
- Read pages without newline translation so CRLF documents keep their exact
  bytes through the repository.

## Capabilities

### New Capabilities

- `vault-repository`: scanning a Wiki Folder into a section/page/asset tree,
  reporting ignored files, ordering children, and the primitive page
  read/write/move/delete repository contract.

### Modified Capabilities

None. The page identity, page format, and page document contracts are reused
unchanged.

## Impact

- New domain modules for the repository port and vault tree value objects.
- New infrastructure adapter over `pathlib`, `Page`, `PagePredicate`, and
  `AtomicWriter`.
- New `cartapacio.debug` command-line module.
- New integration tests over the checked-in `basic` fixture and the temporary
  `VaultBuilder`.
- No GTK imports in the port or tree model; the adapter stays GTK-free too.
- No change to the page header, slug, or document contracts.
