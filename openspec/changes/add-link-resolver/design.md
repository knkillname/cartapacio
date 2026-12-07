# Design

## Context

See `proposal.md`. The scanner already returns destinations with exact spans.
This change adds the vault-aware lookup needed by the rewriter and by the
reader's link behaviour.

## Goals / Non-Goals

- **Goals:** classify destinations, normalize relative and root paths, reject
  escapes, preserve suffixes, and expose a deterministic debug view.
- **Non-Goals:** rewriting links (Change 12), opening targets in the UI, and
  resolving links inside ignored Markdown files or non-page assets.

## Decisions

### 1. Resolver owns a vault index

`VaultIndex` walks a `VaultTree` once and records page file paths, page slugs,
assets, and directories. Directories include the root, every section, and every
page namespace reported by `VaultPageEntry.has_namespace`.

`LinkResolver` takes the index and resolves `(source_slug, destination)` into a
`LinkTarget`. The resolver is pure domain behavior and stays GTK-free.

### 2. Target model

```text
LinkTargetKind: page | asset | directory | external | broken
LinkProblem: empty | escapes-vault | missing

LinkTarget
  kind
  destination
  vault_path: VaultPath | None
  slug: Slug | None
  fragment: str | None
  query: str | None
  problem: LinkProblem | None
```

A page target exposes both its Markdown path and slug. Broken targets keep the
attempted path when one was valid, so the debug command can show what failed.

### 3. Resolution order

1. Reject an empty destination.
2. Detect a scheme or `//` prefix and return external.
3. Split into path, query, and fragment with `urllib.parse.urlsplit`.
4. Decode the path with `unquote`.
5. Resolve relative to the source slug's parent, or from the root for a leading
   `/`; an empty path (fragment-only link) resolves to the source page.
6. Normalize `.` and `..`; a leading `..` is an escape.
7. A trailing `/` asks for a directory. Otherwise try a page file, then a page
   slug without `.md`, then an asset, then a directory.
8. Any remaining destination is broken with a missing reason.

### 4. External schemes are broad

Any `scheme:` match and any `//` prefix is external. This deliberately keeps
`https:`, `mailto:`, `data:`, and other schemes out of vault resolution instead
of enumerating an allow-list.

### 5. Tree traversal and namespace awareness

`VaultPageEntry.has_namespace` is set by the scanner when the sibling directory
exists, even if it is empty. `VaultSection.iter_pages()`,
`VaultPageEntry.iter_pages()`, and `VaultTree.iter_pages()` provide a stable
traversal over pages in source order.

The debug command sorts entries by slug for deterministic output rather than
relying on tree traversal order.

### 6. Debug output

`links --vault PATH` prints one block per page:

```text
Source
  Target.md -> page Target
  Target.md#section -> page Target
  Missing.md -> broken missing
  Target.md -> unmanaged html
```

Managed links print their resolved target kind. Raw HTML is marked unmanaged
even when its destination would resolve. Pages without links print
`(no links)`.

## Risks / Trade-offs

- **Directory links ending in `/` only** → Matches Markdown conventions and
  avoids ambiguity between `w` the page and `w/` the namespace.
- **Page slugs without `.md` are accepted** → Convenient for hand-written links;
  a page wins over an asset of the same extensionless name.
- **Percent-decoding can create escapes** → Normalization runs after decoding
  and rejects them.
- **Index is rebuilt per scan** → Correct and simple; caching arrives with the
  watcher and search index.

## Migration Plan

No data migration. Additive resolver, traversal helpers, and debug subcommand.
