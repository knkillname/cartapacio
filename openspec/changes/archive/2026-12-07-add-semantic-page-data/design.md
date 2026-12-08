# Design

## Context

See `proposal.md`. `PageHeader` already parses a YAML mapping but exposes only
the required fields and `toc`. The raw header is preserved and never regenerated.
Search indexes `Page.body` only. The page menu has one section of document
actions, and the window owns the current page, the vault path, and the link
graph.

## Goals / Non-Goals

**Goals:**

- Optional metadata with lenient, non-fatal validation.
- Unknown keys and the raw header untouched.
- Metadata searchable without a schema change.
- A read-only Page Information dialog that summarizes the current page.
- No new dependency.

**Non-Goals:**

- Editing metadata through a form.
- Changing `schema-version`.
- Alias resolution, redirect navigation, and category pages; later changes own
  those behaviors.
- Replacing the raw header with a serialized version.

## Decisions

### 1. A registry in the domain layer

`cartapacio.domain.pages.metadata` defines `MetadataField`, `MetadataKind`,
`PageMetadata`, `MetadataDiagnostic`, and `MetadataParser`. The parser reads a
mapping and returns the values plus diagnostics. It never raises for optional
fields.

String fields reject empty or non-string values. List fields accept one string
or a list of strings and drop empty or non-string entries. List values are
deduplicated case-insensitively while keeping the first spelling. `toc` accepts
only a boolean. Unknown keys are ignored silently.

`PageHeader` stores `metadata` and `metadata_diagnostics`, and keeps its existing
`toc` attribute for callers.

### 2. Page outline computed from the body

`cartapacio.domain.pages.outline.PageOutline` walks the body once, skips fenced
code blocks, collects ATX headings, chooses the first H1 (or first heading) as
the title fallback, and counts words outside fences. It is GTK-free and cheap
enough to compute when Page Information opens.

### 3. Read-only Page Information dialog

`PageInfoDialog` receives the page, its outline, the modified timestamp, the
inbound and outbound link counts, and the metadata diagnostics. It builds a
boxed list of `Adw.ActionRow` values and a diagnostics section. It has no entry
fields. The page action is `win.page-info`.

The window obtains the modified time from the page file and the link counts from
`LinkGraph`, which gains `inbound_count()` and `outbound_count()`.

### 4. Search includes metadata text

The SQLite index prepends a metadata block to the body when indexing. Existing
databases keep working because the FTS table shape does not change. A query that
matches only metadata still returns the page; the snippet comes from the indexed
text.

## Risks / Trade-offs

- [Metadata text changes snippets] → Acceptable; metadata is page content and
  the query still returns the page.
- [A future field needs a new kind] → Add a registry entry and tests; values not
  in the registry stay unknown and are ignored.
- [Word counts differ from other editors] → Document the source: Markdown body
  outside fenced code.
- [Large headers] → Existing `MAX_HEADER_BYTES` still bounds parsing.
