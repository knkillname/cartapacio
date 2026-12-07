# Proposal

## Why

The header parser can validate a page and preserve its raw front matter, but
nothing yet represents a page's body, writes the creation template, or saves a
document safely. Without that model, later scanning, editing, and move
operations would each reinvent header preservation and could corrupt comments,
unknown keys, or partial files.

## What Changes

- Add `cartapacio.domain.page` with a `Page` value object holding the slug, the
  parsed `PageHeader`, and the body text that follows the front matter.
- Read a page from a vault-relative Markdown path and document text by reusing
  the existing page predicate, rejecting ignored files with their typed reason
  and retaining newer-schema pages as unsupported.
- Create a page from a slug and timezone-aware timestamp, writing the exact
  header contract, a blank line, `# <display name>`, and a trailing blank line.
- Serialize a page by concatenating the preserved raw header with the untouched
  body so an unchanged read/write round trip keeps comments, unknown keys,
  ordering, quoting, and line endings.
- Add an atomic text-save primitive under `cartapacio.infrastructure` that
  writes a temporary file in the destination directory, flushes it, and
  replaces the destination with `os.replace`; failures leave the old file
  intact and remove the temporary file.
- Keep the H1 as creation-time content only; page identity always comes from
  the slug.
- **Out of scope:** vault scanning, repositories, watching, link handling,
  editing UI, autosave scheduling, schema migration, and read-only enforcement
  for newer pages.

## Capabilities

### New Capabilities

- `page-document`: representing, creating, serializing, and atomically saving
  a Cartapacio page while preserving its front matter.

### Modified Capabilities

None.

## Impact

- `src/cartapacio/domain/page.py`: new page document model.
- `src/cartapacio/infrastructure/atomic_write.py`: new filesystem save helper.
- `tests/domain/test_page.py` and `tests/integration/test_atomic_write.py`:
  new coverage for parsing, creation, round trips, and failure cleanup.
- `tests/domain/test_import_boundary.py`: extend the GTK-free import check to
  the new page module.
- No changes to the existing header contract or page classification behavior.
