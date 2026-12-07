# Design

## Context

See `proposal.md` for motivation. The existing domain already provides the
pieces this change composes:

- `PagePredicate` classifies a path and document as a supported page, an
  unsupported page, or an ignored file with a typed reason.
- `Page` carries the slug, the exact header block, and the untouched body, and
  serializes them back.
- `AtomicWriter.atomic_write_text` replaces a file without exposing a partial
  write.
- `Slug` and `VaultPath` validate every relative page path.
- `tests/fixtures/vaults/basic` already contains the section, page-namespace,
  asset, unsupported-page, and invalid-file cases this change must handle.

Nothing in the domain or infrastructure layer imports GTK today, and this
change keeps that boundary.

## Goals / Non-Goals

**Goals:**

- Build the section/page/asset tree from a real directory.
- Expose the full primitive repository surface: scan, read, write, move, and
  delete.
- Report ignored files and case-insensitive collisions without losing data.
- Provide a deterministic debug command over the same adapter used by tests.

**Non-Goals:**

- Moving or deleting a page namespace together with its page. Change 13/27
  owns namespace transactions, link rewriting, and rollback.
- Refusing collisions during rename or move. Change 13 owns that policy.
- Creating missing section directories. Change 25 owns lazy namespace creation.
- Watching the filesystem (Change 15), indexing search (Change 14), and every
  UI consumer (Changes 16 and later).

## Decisions

### 1. Port in the domain, adapter in infrastructure

Add `cartapacio/domain/page_repository.py` with a `PageRepository` protocol and
`cartapacio/infrastructure/filesystem_page_repository.py` with
`FileSystemPageRepository`.

The port accepts and returns domain values only (`Slug`, `Page`, `VaultTree`).
It has no `pathlib` in its signatures, so a later in-memory or test repository
can replace the adapter. The adapter owns all filesystem access and remains
free of `gi`.

Alternative considered: put the protocol and adapter in one infrastructure
module. Rejected because the application layer should depend on the port, not
on the filesystem implementation.

### 2. Two node types under one tree

Add `cartapacio/domain/vault_tree.py`:

```text
VaultTree
  root: VaultSection
  ignored: tuple[IgnoredFile, ...]
  collisions: tuple[PageCollision, ...]

VaultSection
  name: str
  path: VaultPath
  sections: tuple[VaultSection, ...]
  pages: tuple[VaultPageEntry, ...]
  assets: tuple[VaultAsset, ...]

VaultPageEntry
  page: Page
  sections: tuple[VaultSection, ...]
  pages: tuple[VaultPageEntry, ...]
  assets: tuple[VaultAsset, ...]

VaultAsset
  path: VaultPath

IgnoredFile
  path: VaultPath
  problem: HeaderProblem | PathProblem | ScanProblem
```

Both sections and page namespaces carry children because a page namespace can
contain nested directories. The constructor validates that each child list is
sorted and that siblings do not repeat a name.

Alternative considered: one namespace node with an optional page. Rejected
because navigation must distinguish "a section named w" from "the page w with
a namespace", and because two pages (`Roadmap`, `roadmap`) can share the same
directory path.

### 3. Page namespace rule is exact-stem and classification-aware

A directory pairs with a sibling file whose stem matches exactly and whose
document classifies as a page. Unsupported pages count; ignored files do not.
Pairing is case-sensitive, so `w/` pairs only with `w.md`.

A directory whose name is not a valid page name remains a section. Its child
pages are still scanned and become ignored through the normal slug rule; the
scanner does not invent directory-name validation.

Alternative considered: pairing case-insensitively. Rejected because the
filesystem may be case-sensitive and ambiguous, and because collision policy
belongs to Change 13.

### 4. One recursive walk, explicit entry checks

The adapter walks with `os.scandir` (or an equivalent single-level iterator),
processing each directory once:

1. Skip names beginning with `.`.
2. Skip symbolic links before testing whether they are files or directories.
3. Classify regular `.md` files through the page predicate.
4. Treat every other regular file as an asset.
5. Recurse into directories after the sibling pages are known.

The root is always a section, even when `Home.md` exists at the top level.
Sibling pages are indexed by stem before child directories are visited, so the
namespace decision does not depend on enumeration order.

### 5. Read bytes without newline translation

The adapter reads `.md` files as bytes and decodes UTF-8, or opens them with
`newline=""`. `Path.read_text` is not used because its universal-newline mode
would turn CRLF into LF before `PageHeader` captures the raw header.

A `UnicodeDecodeError` becomes `ScanProblem.INVALID_ENCODING` in the ignored
report. An `OSError` becomes `ScanProblem.UNREADABLE`. Neither aborts the scan.

### 6. Ordering is a domain service

Add `VaultOrdering` with a `key(text)` method:

```python
locale.strxfrm(text.casefold())
```

Child nodes sort by `(kind_group, ordering.key(name), name)`, where sections
use group 0 and pages use group 1. The exact name is the deterministic
tie-break for names that collate equally, such as `Roadmap` and `roadmap`.
Assets sort separately with `(ordering.key(name), name)`.

The command entry point calls `locale.setlocale(locale.LC_COLLATE, "")` once
so the process honors the user's locale. The domain service itself does not
mutate process-global locale state. Tests assert section-before-page and stable
tie-breaks rather than an accent order that depends on the host locale.

Alternative considered: Unicode code-point sorting. Rejected because the
masterplan requires locale-aware ordering for the sidebar and section overview.

### 7. Collisions are reported, not resolved

`PageCollision` groups page entries by `(parent slug, casefolded leaf)` when the
group holds more than one page. Both pages stay in the tree and the report
names both slugs. A page and its namespace never form a group because only
pages participate.

Alternative considered: dropping duplicates or failing the scan. Both lose
information the user needs before a rename or move can be refused safely.

### 8. CRUD primitives stay file-level

- `read_page(slug)` builds the path from the slug and returns
  `Page.from_document`, so an unsupported page comes back with
  `is_supported == False`.
- `write_page(page)` calls `AtomicWriter.atomic_write_text` on
  `VaultPath.from_slug(page.slug)`. It does not create parent directories.
- `move_page(source, destination)` checks that the source exists and the
  destination does not, then renames only the Markdown file. Body, H1, links,
  namespace, and assets are untouched.
- `delete_page(slug)` unlinks only the Markdown file.

The move pre-check has a small time-of-check/time-of-use window. The app is
single-user and local, and Change 13 adds the transaction layer that needs a
stronger guarantee; using `renameat2(RENAME_NOREPLACE)` would add
platform-specific code for no current benefit.

### 9. Debug command is a thin adapter consumer

Add `src/cartapacio/debug.py`, runnable as
`python -m cartapacio.debug scan --vault PATH`. It constructs
`FileSystemPageRepository`, calls `scan()`, and prints:

```text
Projects/
  Design/
    Notes
  Roadmap
  roadmap
2026_notes
diseño
Home
newer (unsupported)
w
  Child
  diagram.png

Ignored:
  My Page.md: invalid-slug
  malformed.md: malformed-header
  missing-header.md: missing-header
  missingheader.md: missing-header

Collisions:
  Projects/Roadmap <-> Projects/roadmap
```

Sections end with `/`; unsupported pages carry `(unsupported)`; assets are
bare names. The ignored and collision sections are omitted when empty. A
missing or non-directory vault prints an error and exits with status 1.

## Risks / Trade-offs

- **Locale-dependent output** → Tests assert structure and stable tie-breaks;
  exact accent order is not asserted.
- **Skipping symlinks hides linked content** → The vault stays a closed tree
  with no cycles or escapes. Revisit if a real user needs linked assets.
- **Both case-variant pages remain visible** → Intentional until Change 13
  refuses ambiguous operations. The collision report makes the state explicit.
- **Move pre-check race** → Acceptable for a local single-user app; Change 13
  adds transaction and rollback semantics.
- **Non-UTF-8 Markdown becomes unreadable** → Reported with a reason instead of
  crashing the scan; Change 33 owns the review UI.
- **Large vaults** → One directory walk and one read per Markdown file; no
  caching yet. Change 14 adds the search index and Change 15 the watcher.

## Migration Plan

No data migration. New modules and a new debug command are additive. Verify
with `hatch check`, `hatch test --cover`, and:

```text
hatch run python -m cartapacio.debug scan --vault tests/fixtures/vaults/basic
```
