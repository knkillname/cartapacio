# Tasks

## 1. Front matter and plugin contract

- [x] 1.1 Add the optional `toc` boolean to `PageHeader.parse`; verify true, false, absent, and non-boolean values.
- [x] 1.2 Add `DocumentDecorator`, heading anchors, and heading collection to the plugin API and renderer; verify the kernel stays GTK-free.
- [x] 1.3 Add host document decoration with failure isolation and verify a broken decorator leaves the content intact.

## 2. Table of contents plugin

- [x] 2.1 Add the TOC heading decorator and generated nav with stable unique anchors, level classes, skip link, and accessible label; verify unit tests.
- [x] 2.2 Register the TOC plugin in the built-in registry and verify it is enabled by default.
- [x] 2.3 Pass `toc: true` from the page header through the preview view and renderer; verify a UI page with headings gets a TOC and a page without the switch does not.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation for the switch, anchors, accessibility, and limits; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-table-of-contents --strict`.

## Workflow follow-up

- Sync the `table-of-contents` and `plugin-system` deltas, then archive the
  change.
- Add the user-visible TOC behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark the TOC done and point at
  `add-link-graph-and-backlinks`.
