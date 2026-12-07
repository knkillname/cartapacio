# Design

## Context

See `proposal.md` — Why. Change 06 provides `Slug` and `VaultPath`; Change 07
provides `PageHeader` with the exact `raw` front-matter block and
`PagePredicate` with typed rejection reasons. The domain package is GTK-free and
has a test-backed import boundary. There is no infrastructure package yet; the
repository adapter arrives with Change 09.

The HIG design brief requires autosave to replace a temporary file in the same
directory, so the save primitive is needed before the editor exists. The page
model and the save primitive have different responsibilities: one is pure data,
the other touches the filesystem.

## Goals / Non-Goals

**Goals:**

- One page model that later scanning, reading, editing, and moving can share.
- Exact header and body preservation without reserializing YAML.
- A deterministic creation template.
- A filesystem save helper with failure cleanup and same-directory replacement.
- Typed rejection when a document cannot become a page.

**Non-Goals:**

- Reading or writing files from the page model itself.
- Vault scanning, a repository port, external-change detection, or autosave
  scheduling.
- Parsing the H1, links, or attachments.
- Migrating or rewriting headers, or enforcing read-only mode for newer pages.
- Preserving symlink targets, directory fsync, or concurrent writers.

## Decisions

### A `Page` is a slug, header, and untouched body

Create `src/cartapacio/domain/page.py` with a frozen, slotted `Page` dataclass:

- `slug: Slug`
- `header: PageHeader`
- `body: str`

`Page.to_document()` returns `header.raw + body`. No numeric span field is
stored: `PageHeader.raw` is already the exact prefix of the source document, so
its length is the body offset. A separate integer could drift from `raw`, while
the concatenation makes the round-trip invariant obvious.

Storing the whole source document instead of splitting it was rejected because
it would leave callers guessing where the body starts and would make editing
ambiguous. Storing only parsed header fields was rejected because it cannot
preserve comments, unknown keys, ordering, or quoting.

`is_supported` delegates to `header.is_supported`. A newer-schema page is still
representable so Change 34 can open it read-only; this change does not enforce
that policy.

### Read through the existing predicate

`Page.from_document(relative_path: str, document: str)` calls
`PagePredicate.evaluate`. An `IGNORED` verdict raises `PageDocumentError` with
the predicate's `problem` (`HeaderProblem` or `PathProblem`). Otherwise the body
is `document[len(header.raw):]`, and `PAGE` and `UNSUPPORTED` both yield a page.

Reusing the predicate avoids a second slug/header validation path and keeps the
typed reasons consistent with Change 07. Constructing a page from a `Slug` and
text directly was rejected because it would skip the `.md` and slug checks and
let invalid paths reach later code.

### Create by building the template and parsing it

`Page.create(slug: Slug, created: datetime.datetime) -> Page` builds:

```text
---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "<UTC ISO 8601 with Z>"
---

# <slug.display_name>
```

The template ends with a trailing blank line. The timestamp is converted to UTC
and written quoted with a `Z` suffix to match the contract example. A naive
timestamp raises `ValueError`.

The method then calls `Page.from_document(f"{slug}.md", template)` instead of
constructing a `PageHeader` by hand. This costs one cheap YAML parse and
guarantees that generated pages satisfy the same parser every read uses. A
second serializer for headers was rejected because it would eventually diverge
from the parser's field rules.

The H1 uses `slug.display_name`; it is written once and never consulted when
reading. `Page.from_document` ignores the H1 entirely, so a user editing it
cannot change page identity.

### Keep the save helper in `infrastructure`

Create `src/cartapacio/infrastructure/atomic_write.py` with
`atomic_write_text(path: pathlib.Path, text: str, *, encoding: str = "utf-8")`.

The helper:

1. Creates a temporary file with `tempfile.mkstemp` in `path.parent`, using a
   hidden prefix and `.tmp` suffix.
2. Writes through `os.fdopen(..., newline="")`, flushes, and calls
   `os.fsync` so line endings are not translated and the bytes reach the file
   before replacement.
3. Copies the existing file mode to the temporary file when the destination
   exists, so replacing a `0644` page does not silently make it `0600`.
4. Calls `os.replace(temporary, path)`.
5. On any exception, removes the temporary file and re-raises.

The parent directory is not created; callers decide whether a missing section
is an error. The helper does not swallow `OSError`, so Change 35 can show a
failure banner.

A direct `Path.write_text` was rejected because a crash or write error can leave
a truncated page. A temp file in the system temp directory was rejected because
`os.replace` is only atomic within one filesystem. `NamedTemporaryFile` was
rejected because the explicit descriptor and path make cleanup and mode copying
clearer.

### Test boundaries and the masterplan path

Domain tests live in `tests/domain/test_page.py`; the filesystem save tests live
in `tests/integration/test_atomic_write.py` because they use real temporary
directories and monkeypatch `os.replace`. The masterplan's earlier
`tests/domain/test_atomic_write.py` path is updated to match the layer split.

`tests/domain/test_import_boundary.py` imports the new page module and the
atomic helper in a fresh process and asserts `gi` is absent.

## Risks / Trade-offs

- [The page model accepts unsupported pages and can serialize them] → no UI or
  repository writes them yet; Change 34 adds read-only enforcement before users
  can edit them.
- [A killed process can leave a `.tmp` file] → exception cleanup handles normal
  failures; stale temp files are harmless and can be ignored by the scanner.
- [The save helper does not fsync the directory] → rename durability across a
  power loss is outside this local-first app's current guarantee.
- [New files inherit `mkstemp`'s `0600` mode] → existing page permissions are
  preserved; new-file mode policy can be revisited with packaging.
- [Symlinks are replaced rather than followed] → vault pages are regular files;
  symlink handling is not part of the current contract.
- [Creation re-parses the template] → negligible cost, and it keeps creation and
  reading on one validation path.

## Migration Plan

1. Add `page.py` with the page model, error type, creation, and serialization.
2. Add domain tests for supported, unsupported, ignored, creation, and
   round-trip cases.
3. Add `infrastructure/atomic_write.py` and its filesystem failure tests.
4. Extend the domain import-boundary test.
5. Run `hatch check`, `hatch test --cover`, and
   `openspec validate add-page-document-model --strict`.
6. Rollback is a normal revert; no user data is migrated.

## Open Questions

None.
