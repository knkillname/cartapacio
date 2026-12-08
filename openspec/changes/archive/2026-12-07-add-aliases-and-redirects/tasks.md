# Tasks

## 1. Alias and redirect domain

- [x] 1.1 Index page aliases in `VaultIndex` with normalization, real-target precedence, deterministic winners, and collisions; verify resolver tests.
- [x] 1.2 Add `NavigationIndex` with redirect chain following, cycle detection, and typed problems; verify unit tests.
- [x] 1.3 Verify alias links work through `LinkResolver` and the link graph.

## 2. Application surface

- [x] 2.1 Resolve redirects before history in the window, show error dialogs for broken chains, and add alias-aware preview navigation; verify UI tests.
- [x] 2.2 Add alias collisions and redirect problems to Page Information, and aliases to What Links Here; verify UI tests.
- [x] 2.3 Add `cartapacio.debug aliases`; verify deterministic integration output.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-aliases-and-redirects --strict`.

## Workflow follow-up

- Sync the `aliases-and-redirects` and `markdown-links` deltas, then archive the
  change.
- Add the user-visible behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark this change done and point at
  `add-categories`.
