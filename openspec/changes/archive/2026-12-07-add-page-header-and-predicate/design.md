# Design

## Context

See `proposal.md` — Why. Change 06 added the `cartapacio.domain` package with
`PageName`, `Slug`, and `VaultPath`; the domain layer is standard-library only
and has a test-backed ban on `gi` imports. Change 05 added fixture pages whose
headers and invalid cases this change must classify.

The HIG design brief already names a safe YAML parser as a planned runtime
dependency. PyYAML is available from Ubuntu as `python3-yaml` and installed on
the host, so the Hatch environments see it through `system-packages`.

The specs define the observable header contract and classification outcomes.
This design chooses the parser boundary, error taxonomy, and module layout.

## Goals / Non-Goals

**Goals:**

- One parser that every later scanner, watcher, reader, and writer can share.
- Machine-readable rejection reasons for the Change 09 scanner and Change 33
  review UI.
- Raw front-matter preservation so Change 08 can round-trip unknown keys and
  comments.
- Pure domain code with no display, filesystem, or GTK dependency.

**Non-Goals:**

- Parsing or validating the Markdown body, H1, links, or attachments.
- Reading files from disk or walking a vault.
- Opening newer pages read-only in the UI or disabling controls.
- Writing, migrating, or repairing headers.
- Detecting duplicate YAML keys or reserializing front matter.

## Decisions

### Two modules: header parsing and page classification

Create `src/cartapacio/domain/page_header.py` and
`src/cartapacio/domain/page_predicate.py`.

`page_header.py` owns the front-matter contract: extraction, safe loading,
required fields, schema support, and the exact raw block. `page_predicate.py`
composes that parser with `Slug.from_page_path`; it owns the `.md` check and the
final page/ignored decision. Keeping classification out of the parser lets the
scanner call the header parser alone when it already has a valid slug.

A single `page.py` module was rejected because Change 08 introduces the page
document model there; classifying paths is a different responsibility.

### PyYAML with a safe loader

Add `PyYAML>=6.0` to `[project.dependencies]` and parse the inner front matter
with `yaml.safe_load`. The safe loader only constructs standard mappings and
scalars, so tags that request arbitrary Python objects fail as malformed YAML.

A hand-written `key: value` parser was rejected: it would accept a private
subset of YAML while the contract and fixtures call the block YAML, and future
headers may use lists or quoting. `ruamel.yaml` was rejected as a heavier
dependency with round-trip features this change does not need; the raw block
already handles preservation.

### Extract from lines and keep the exact block

Read the document with `splitlines(keepends=True)`. The first line must equal
`---` after removing a trailing `\r\n` or `\n`; otherwise the result is
`MISSING_HEADER`. Scan forward for a closing line equal to `---`. If the end of
the document is reached first, the result is `MALFORMED_HEADER`.

The `PageHeader.raw` field is `"".join(lines[:closing_index + 1])`, including
both fences and their original line endings. Comments, key order, quoting, and
unknown keys therefore survive without a YAML round trip. The body is not
included.

Later `---` lines in the Markdown body are irrelevant because scanning stops at
the first closing fence.

### Bound the header at 64 KiB

Accumulate the UTF-8 byte length of the opening fence and each scanned line.
When the total exceeds `64 * 1024` before a closing fence is found, raise
`HEADER_TOO_LARGE`. This prevents an attacker or a corrupted file from making
the YAML loader consume an unbounded document. Bytes are counted rather than
characters so multibyte headers have a predictable memory ceiling.

### Typed parsing errors

`PageHeader.parse(document: str) -> PageHeader` raises
`PageHeaderError(ValueError)` with a `problem` field. `HeaderProblem` is a
`StrEnum` with `MISSING_HEADER`, `MALFORMED_HEADER`, `HEADER_TOO_LARGE`,
`WRONG_CONTENT_TYPE`, `MISSING_FIELD`, and `INVALID_FIELD`.

The predicate needs two path-level reasons that the header parser never
produces. `PathProblem` is a separate `StrEnum` with `NOT_MARKDOWN` and
`INVALID_SLUG`. `PageVerdict.problem` is typed as
`HeaderProblem | PathProblem | None`; both are string enums, so a scanner report
can use `.value` without mapping tables.

A bare `ValueError` was rejected because callers need stable reasons, and a
single shared enum was rejected because it would put slug concerns in the
header module.

### PageHeader fields and version support

`PageHeader` is a frozen, slotted dataclass with:

- `content_type: str`
- `schema_version: int`
- `created: datetime.datetime`
- `raw: str`

`is_supported` returns `schema_version <= SUPPORTED_SCHEMA_VERSION`, where
`SUPPORTED_SCHEMA_VERSION` is `1`.

Required-field validation:

- `content-type` must be the exact string
  `text/vnd.cartapacio.page+markdown`.
- `schema-version` must be an `int` of at least 1; `bool` is rejected because
  it is an `int` subclass.
- `created` must yield a timezone-aware datetime. Strings are parsed with
  `datetime.datetime.fromisoformat`; a native YAML datetime is accepted only
  when it already has a timezone. Naive values are `INVALID_FIELD`.

Missing keys raise `MISSING_FIELD`; present but wrongly typed or unparsable
values raise `INVALID_FIELD`. A wrong content type raises
`WRONG_CONTENT_TYPE` even though the key is present.

Unknown keys are not validated; `raw` preserves them.

### PageVerdict classification

`PageStatus` is a `StrEnum` with `PAGE`, `UNSUPPORTED`, and `IGNORED`.
`PageVerdict` is a frozen, slotted dataclass with `status`, optional `slug`,
optional `header`, and optional `problem`.

`PagePredicate.evaluate(relative_path: str, document: str) -> PageVerdict`
performs these checks in order:

1. If the path does not end with `.md`, return `IGNORED` with
   `NOT_MARKDOWN`.
2. Parse the slug with `Slug.from_page_path`; a `ValueError` returns `IGNORED`
   with `INVALID_SLUG`.
3. Parse the header; a `PageHeaderError` returns `IGNORED` with its problem and
   the already-valid slug.
4. Return `UNSUPPORTED` when the header is newer than the supported version,
   otherwise `PAGE`.

`PageVerdict.is_page` is true for `PAGE` and `UNSUPPORTED`;
`PageVerdict.is_supported` is true only for `PAGE`. This makes a newer file a
tree page that later code can open read-only, while invalid files never become
pages.

The predicate is pure and accepts document text; it never opens a file.

### Preserve raw text, not parsed unknown values

`PageHeader` does not expose the parsed unknown mapping. The raw block is the
preservation mechanism required by Change 08, and keeping arbitrary YAML values
out of the value object avoids unhashable fields and type ambiguity. Tests
assert that unknown keys and comments remain in `raw`.

## Risks / Trade-offs

- [PyYAML becomes a runtime dependency] → it is in the HIG dependency plan and
  Ubuntu ships `python3-yaml`; Change 42 must list it for packaging.
- [Safe load still permits large or deeply nested YAML] → the 64 KiB cap bounds
  input size; YAML depth limits remain a loader concern.
- [Duplicate YAML keys are silently resolved by PyYAML] → duplicate keys are
  outside the current contract; raw text still preserves the file, and a later
  change can add detection without changing this API.
- [Rejecting unquoted naive timestamps may surprise hand-edited headers] → the
  error reason is machine-readable and the contract example quotes a UTC value;
  callers can present it later.
- [Raw text includes platform line endings] → callers that compare headers
  should compare the parsed fields, not `raw`; Change 08 preserves bytes.
- [The predicate does not read files] → adapters remain responsible for read
  errors, which are distinct from format errors.

## Migration Plan

1. Declare PyYAML and verify the Hatch environments resolve the host package.
2. Add `page_header.py` with constants, error types, and `PageHeader.parse`.
3. Add `page_predicate.py` with verdict types and `PagePredicate.evaluate`.
4. Add domain tests using fixture-shaped documents and the invalid cases from
   `tests/fixtures/vaults/basic`.
5. Run `hatch check`, `hatch test --cover`, and
   `openspec validate --strict`.
6. Rollback is a normal revert; no user data or header is migrated.

## Open Questions

None.
