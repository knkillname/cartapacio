# Tasks

## 1. Category domain

- [x] 1.1 Add `Category` and `CategoryIndex` with normalization, stable spelling, sorted pages, counts, `update_page`, and `remove_page`; verify unit tests.
- [x] 1.2 Cover duplicate claims, casing, empty indexes, unknown keys, and refresh behavior.

## 2. Category surfaces

- [x] 2.1 Add the reusable category chip widget and show it in Page Information.
- [x] 2.2 Add a compact category footer below the rendered page and hide it when empty; verify UI tests.
- [x] 2.3 Add the category browser dialog, the `win.categories` action, and primary-menu entry; verify standard navigation.
- [x] 2.4 Add the search category filter and preserve its selection across index refreshes; verify UI tests.

## 3. Lifecycle

- [x] 3.1 Build the index on vault load and update it after autosave, external reload, moves, and deletes.
- [x] 3.2 Refresh the browser snapshot and search choices whenever the index changes.

## 4. Documentation and verification

- [x] 4.1 Add user and developer documentation; update indexes and the changelog; verify `hatch run docs`.
- [x] 4.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-categories --strict`.

## Workflow follow-up

- Sync the `categories` delta, then archive the change.
- Add the user-visible behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark this change done and point at
  `add-special-pages`.
