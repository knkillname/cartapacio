# Tasks

## 1. Metadata and outline domain

- [x] 1.1 Add the metadata registry, parser, values, and diagnostics; verify valid fields, invalid values, scalar lists, deduplication, and unknown keys.
- [x] 1.2 Attach metadata and diagnostics to `PageHeader` without changing `raw`; verify required-field behavior and schema compatibility.
- [x] 1.3 Add `PageOutline` for title, headings, and word count; verify fenced code and empty pages.

## 2. Search and link counts

- [x] 2.1 Include metadata text in the SQLite search document; verify a metadata-only match returns the page.
- [x] 2.2 Add inbound and outbound counts to `LinkGraph`; verify counts for pages with links and missing targets.

## 3. Page Information surface

- [x] 3.1 Add the read-only `PageInfoDialog` with title, times, words, headings, metadata, link counts, and warnings; verify rows, empty values, and diagnostics.
- [x] 3.2 Add the `win.page-info` action and page-menu entry; verify the dialog opens for the current page and the source stays unchanged.

## 4. Documentation and verification

- [x] 4.1 Add user and developer documentation; verify `hatch run docs`.
- [x] 4.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-semantic-page-data --strict`.

## Workflow follow-up

- Sync the `page-metadata` and `page-format` deltas, then archive the change.
- Add the user-visible behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark this change done and point at
  `add-aliases-and-redirects`.
