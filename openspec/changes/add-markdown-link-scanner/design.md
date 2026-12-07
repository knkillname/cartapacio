# Design

## Context

See `proposal.md` for motivation. The link rewriter in Change 12 must modify
only destination bytes, so the scanner must report precise spans. The project
already uses `markdown-it-py` only in the planned preview layer, and its tokens
do not expose inline destination spans. This change therefore uses a
conservative custom scanner and adds no parser dependency.

## Goals / Non-Goals

**Goals:**

- Find inline links, images, reference definitions, and raw HTML link
  destinations.
- Report exact destination spans and enough metadata for resolution and
  rewriting.
- Skip code and comments so hidden examples never become links.

**Non-Goals:**

- Full CommonMark parsing, nested link text, escaped brackets, or multi-line
  link syntax. The scanner is conservative: when a construct is ambiguous, it
  is skipped rather than guessed.
- Rewriting links (Change 12), resolving paths (Change 11), or rendering
  Markdown (preview change).
- Reference usages as separate destinations. A definition owns its one span;
  labels that use it are attached to that definition.

## Decisions

### 1. Port in the domain, adapter in infrastructure

`cartapacio/domain/link_scanner.py` defines `LinkOccurrence`, `LinkStyle`,
`LinkKind`, and the `MarkdownLinkScanner` protocol.
`cartapacio/infrastructure/markdown_link_scanner.py` defines
`SourceSpanLinkScanner`.

The value objects and protocol have no filesystem or GTK dependency. The
adapter is a pure text transformer, so it is tested from the domain suite while
still living on the infrastructure side of the boundary.

### 2. Occurrence model

```text
LinkOccurrence
  destination: str
  destination_span: (start, end)
  style: inline | reference | html
  kind: link | image
  fragment: str | None
  title: str | None
  raw: str
  labels: tuple[str, ...] = ()
  definition: bool = False

is_managed -> style is not html
splice(document, replacement) -> str
```

`destination` retains fragments and query suffixes. `fragment` is the decoded
text after `#` only when present. `labels` is populated for reference
definitions and is empty for inline and HTML occurrences.

Alternative considered: a separate usage occurrence for every reference use.
Rejected because several uses would share one destination span and force every
consumer to deduplicate before rewriting.

### 3. Masking runs before link matching

The scanner builds a boolean mask over the source:

1. Fenced code blocks opened by ``` or ~~~ and closed by the same marker.
2. Lines indented by four spaces or a tab.
3. Inline code spans delimited by matching backtick runs.
4. HTML comments from `<!--` to `-->`.

Every candidate match is discarded when any character in its destination span
is masked. Masking is intentionally line-oriented for indented code; a list
continuation indented by four spaces may be skipped too, which is safe for a
link rewriter because it never changes a link it cannot prove is real.

### 4. Matching is conservative and span-based

- Inline links and images use a non-greedy bracket match followed by a
  parenthesised destination and optional quoted title.
- Angle-bracket destinations exclude the brackets from the span.
- Reference definitions are matched at line start with up to three leading
  spaces.
- Reference labels are collected from `[text][label]` and `[text][]` forms,
  normalized by casefolding and collapsing whitespace.
- Raw HTML anchors and images are matched as tags, then their `href` or `src`
  attribute value becomes the destination.

Nested brackets, escaped brackets, and destinations containing unescaped
parentheses are left unmatched. This is acceptable for a conservative v1 and
is covered by a golden test that documents the boundary.

### 5. Destination splicing lives on the occurrence

`LinkOccurrence.splice(document, replacement)` returns
`document[:start] + replacement + document[end:]`. It never normalizes or
re-encodes the replacement. Callers that need encoding do it before splicing,
which keeps this operation byte-exact and easy to test with CRLF input.

## Risks / Trade-offs

- **Conservative parser misses unusual Markdown** → The scanner skips rather
  than corrupts; golden tests document supported forms.
- **Indented-code masking may hide list continuations** → A hidden link is
  better than a rewritten code sample; Change 12 only rewrites resolved links.
- **Reference labels are associated, not duplicated** → Consumers see one
  writable span per definition; unresolved reference-only links are outside
  this change's destination model.
- **HTML tags are matched textually** → Only simple `href`/`src` attributes are
  reported; complex or multiline tags remain untouched and unmanaged.

## Migration Plan

No data migration. Additive domain and infrastructure modules plus tests.
