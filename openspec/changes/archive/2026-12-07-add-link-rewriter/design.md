# Design

## Context

See `proposal.md`. The rewriter composes `SourceSpanLinkScanner`, `VaultIndex`,
and `LinkResolver`; it never reserializes Markdown.

## Goals / Non-Goals

- **Goals:** rewrite mapped page, asset, and directory destinations, preserve
  style and metadata, report unmanaged HTML, and support a moved source page.
- **Non-Goals:** filesystem transactions, link discovery outside one document,
  rewriting raw HTML, and rewriting links in non-page assets.

## Decisions

### 1. Explicit target maps

`LinkTargetMap` holds old-to-new mappings for pages (`Slug -> Slug`), assets
(`VaultPath -> VaultPath`), and directories (`VaultPath -> VaultPath`). Change
13 builds the map from the operation it is performing; the rewriter does not
guess renamed targets.

### 2. Rewriter signature

```text
LinkRewriter(scanner, old_index, targets)
rewrite(source, new_source, document) -> RewriteResult

RewriteResult
  document: str
  changes: tuple[LinkRewrite, ...]
  unmanaged: tuple[LinkOccurrence, ...]

LinkRewrite
  source: Slug
  old_destination: str
  new_destination: str
  style: LinkStyle
  kind: LinkKind
  definition: bool
```

`source` is the page's old slug and `new_source` is its new slug. Both are
needed to recompute relative destinations when the page itself moves.

### 3. Rewrite pipeline

1. Scan the document.
2. Resolve every managed occurrence against the old index and old source.
3. Map a page, asset, or directory target through `LinkTargetMap`.
4. Rebuild only the destination path, preserving root style, `.md` presence,
   query, fragment, and angle brackets.
5. Apply changed destinations in reverse source order so earlier offsets stay
   valid.
6. Report raw HTML occurrences as unmanaged and leave all unmapped or broken
   destinations untouched.

### 4. Destination reconstruction

- Root-style links keep a leading `/`.
- Relative links use `posixpath.relpath` from the new source parent.
- Page destinations keep `.md` only when the old destination had it.
- Directory destinations keep a trailing `/`.
- Query precedes fragment.
- The new path is percent-encoded with `/` kept safe.

### 5. Reverse splicing

Because destination lengths differ, changes are applied from the end of the
document toward the start. Each splice uses the original span and leaves the
untouched prefix and suffix byte-identical.

## Risks / Trade-offs

- **Mapped targets only** → The rewriter cannot invent a rename; Change 13 must
  supply a complete map.
- **Percent-encoding new paths** → Non-ASCII or spaced asset paths become
  encoded, which is valid Markdown but may differ from hand-written style.
- **Reference usages are not rewritten** → Rewriting the single definition span
  is sufficient and avoids duplicate edits.
- **Raw HTML remains unmanaged** → Preserves the documented v1 boundary.

## Migration Plan

No data migration. Additive domain rewriter and tests.
