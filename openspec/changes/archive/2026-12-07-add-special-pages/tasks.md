# Tasks

## 1. Special pages snapshot

- [x] 1.1 Add `SpecialPages` with All pages, Categories, Wanted, Orphaned, and injectable Random selection; verify unit tests.
- [x] 1.2 Cover supported-only filtering, ignored files, empty vaults, deterministic ordering, and counts.

## 2. Special pages dialog

- [x] 2.1 Build the dialog with a counted view selector, list/empty stacks, accessible labels, close, and refresh controls.
- [x] 2.2 Add All pages, Categories, Wanted, Orphaned, and Random views with standard navigation.
- [x] 2.3 Add loading, empty, and stale states; mark stale on graph or category updates and refresh from current indexes; verify UI tests.

## 3. Window integration

- [x] 3.1 Add `win.special-pages` and `win.random-page` actions, accelerators, and shortcut-dialog entries.
- [x] 3.2 Wire the snapshot builders, page/category callbacks, and stale notifications; verify UI and end-to-end tests.

## 4. Documentation and verification

- [x] 4.1 Add user and developer documentation; update indexes and the changelog; verify `hatch run docs`.
- [x] 4.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-special-pages --strict`.

## Workflow follow-up

- Sync the `special-pages` delta, then archive the change.
- Add the user-visible behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark this change done and point at
  `add-local-plugin-loading`.
