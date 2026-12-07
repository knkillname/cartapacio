# Tasks

## 1. Search port and value

- [x] 1.1 Add `SearchResult` and the `SearchIndex` protocol; verify the GTK-free boundary and result fields.
- [x] 1.2 Add query-term sanitizing; verify empty and punctuation-only queries return no results.

## 2. SQLite FTS5 adapter

- [x] 2.1 Add `SqliteSearchIndex` with a per-vault XDG cache path; verify two vaults use different files and the vault is untouched.
- [x] 2.2 Implement index, remove, and rebuild; verify replacing an entry, removing a page, and rebuilding a missing index.
- [x] 2.3 Implement title/body/snippet/rank queries; verify body matches, front matter exclusion, snippets, and deterministic ordering.

## 3. Debug search command

- [x] 3.1 Add `search --vault PATH --query TEXT` to `cartapacio.debug`; verify it rebuilds, queries, and prints slug, title, and snippet.
- [x] 3.2 Add CLI tests for matches, no matches, and a missing vault.

## 4. Integration verification

- [x] 4.1 Update the GTK-free import boundary test and verify the search modules import without `gi`.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes with full coverage of the new modules.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
