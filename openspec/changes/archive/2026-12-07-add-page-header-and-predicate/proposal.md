# Proposal

## Why

Markdown files enter the vault from editors, downloads, and other tools, so the
application needs one authoritative definition of what makes a file a
Cartapacio page. Without a shared header parser and predicate, the scanner,
reader, and writer could disagree about validity and a newer page format could
be opened as editable and overwritten.

## What Changes

- Add `cartapacio.domain.page_header` with a `PageHeader` value object that
  parses the first YAML front-matter block of a document.
- Require the `text/vnd.cartapacio.page+markdown` content type, an integer
  schema version of at least 1, and a timezone-aware ISO 8601 `created`
  timestamp.
- Load front matter with `yaml.safe_load`, cap the header at 64 KiB, and reject
  malformed YAML, missing fields, wrong content types, invalid values, and
  oversized headers.
- Keep the exact front-matter block in `PageHeader.raw` so comments and unknown
  keys survive later writes, and expose whether the schema version is supported.
- Add `cartapacio.domain.page_predicate` with `PagePredicate` and a
  `PageVerdict` that classifies a vault-relative path and document as a
  supported page, a newer unsupported page, or an ignored file with a reason.
- Require a `.md` path, a valid slug, and a valid header for a page; a newer
  schema version yields a page marked unsupported rather than an ignored file.
- Add `PyYAML>=6.0` as the runtime YAML parser.
- **Out of scope:** body parsing and the full page model, filesystem scanning,
  UI read-only enforcement, header writing or migration, and link handling.

## Capabilities

### New Capabilities

- `page-format`: the Cartapacio front-matter contract and the rules that decide
  whether a file is a supported page, an unsupported newer page, or an ignored
  file.

### Modified Capabilities

None.

## Impact

- `pyproject.toml`: add the `PyYAML` runtime dependency.
- `src/cartapacio/domain/`: new header and predicate modules; no `gi` imports.
- `tests/domain/`: header parsing, predicate classification, and edge-case
  tests for fixture-shaped documents.
- No UI, filesystem adapter, or page serialization changes.
