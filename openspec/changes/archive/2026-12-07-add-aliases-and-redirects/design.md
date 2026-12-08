# Design

## Context

See `proposal.md`. `PageHeader.metadata` already exposes `aliases` and `redirect`
with non-fatal diagnostics. `VaultIndex` and `LinkResolver` already classify
paths for preview navigation, link rewriting, the link graph, and the debug CLI.
The window maps preview file URIs to sidebar keys, and history records one node
per navigation.

## Goals / Non-Goals

**Goals:**

- One alias table per scanned vault, case-insensitive and deterministic.
- Alias resolution through the existing resolver so every consumer agrees.
- Redirect chains resolved once with cycle detection.
- Visible, non-crashing diagnostics.
- No document rewrites.

**Non-Goals:**

- Automatic redirect creation on rename.
- `#REDIRECT` syntax.
- Cross-vault aliases.
- Rewriting alias links during rename beyond what the existing resolver does.

## Decisions

### 1. Aliases live in `VaultIndex`

Each page's aliases are collected while the tree is indexed. An alias key trims
surrounding whitespace, a leading `./`, a trailing `.md`, and trailing slashes,
collapses internal whitespace, and case-folds. Lookup tries the full normalized
path first and then its leaf, so a link written in a section can still match a
global alias name.

Real page, asset, and directory matches are checked before aliases, so adding an
alias never shadows real content. When several pages claim one key, the
alphabetically first slug wins. `VaultIndex.alias_collisions()` returns every
claim sorted by key and slug.

### 2. `NavigationIndex` resolves redirects

`cartapacio.domain.links.navigation.NavigationIndex` builds a `VaultIndex` and a
`LinkResolver`, then resolves each page's `redirect` with the same rules as a
Markdown link. It follows chains with a visited set and a fixed limit.

`RedirectProblem` covers `missing`, `external`, `not-a-page`, and `cycle`.
`Redirect` records the source, the final target when successful, the problem
when not, and the visited chain for diagnostics. Records are sorted by source
slug.

### 3. Redirects resolve before history

`CartapacioWindow._navigate()` asks `NavigationIndex` for the final target before
it records history. A successful redirect therefore adds only the target. A
problem shows an `Adw.AlertDialog` and leaves the current view unchanged.

The window exposes the last redirect dialog for tests and stores the navigation
index next to the link graph. Alias-aware preview navigation falls back to
`NavigationIndex.alias_target()` when the file path has no sidebar node.

### 4. Diagnostics surfaces

- Page Information gains a **Link Warnings** group built from the page's alias
  collisions and redirect problem.
- What Links Here shows an "Also known as" line when the page has aliases.
- `cartapacio.debug aliases` prints `Aliases`, `Collisions`, `Redirects`, and
  `Redirect Problems` sections in stable order.

## Risks / Trade-offs

- [Aliases can shadow each other] → Deterministic first-slug winner and a
  visible collision report.
- [Redirect pages become hard to edit] → Following the spec keeps navigation
  canonical; the front matter remains the edit surface when opened directly by
  tools.
- [Alias resolution changes rename rewriting] → Alias links resolve to real
  pages, so existing rewriting updates them to canonical paths instead of
  leaving a stale alias.
- [A broken redirect shows a dialog during restore] → Only when the page is
  actually opened; the view stays unchanged.
