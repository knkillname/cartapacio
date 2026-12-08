# Tasks

## 1. Graph model

- [x] 1.1 Add optional link text to `LinkOccurrence`, the Markdown scanner, and its tests.
- [x] 1.2 Add `LinkGraph` with backlinks, wanted pages, orphaned pages, deterministic ordering, and self-link exclusion; verify unit tests.
- [x] 1.3 Add `LinkGraph.update_page` and verify that repeated updates replace a page's old records.

## 2. Application surface

- [x] 2.1 Add `BacklinksDialog` with source, link text, context, empty state, and open callback; verify unit/UI tests.
- [x] 2.2 Build the graph in `set_vault`, refresh it on autosave, and wire the **What Links Here** page action; verify the window tests.
- [x] 2.3 Add `cartapacio.debug graph` and verify deterministic output.
- [x] 2.4 Add a 5,000-page graph-build performance assertion.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-link-graph-and-backlinks --strict`.

## Workflow follow-up

- Sync the `link-graph` and `markdown-links` deltas, then archive the change.
- Add the user-visible behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark the graph done and point at
  `add-semantic-page-data`.
