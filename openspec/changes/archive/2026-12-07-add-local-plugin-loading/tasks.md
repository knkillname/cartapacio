# Tasks

## 1. Local plugin domain

- [x] 1.1 Add the author field and the fixed capability vocabulary.
- [x] 1.2 Add `LocalPluginRepository` with per-user discovery, manifest validation, import isolation, duplicate handling, install, and remove; verify unit tests.
- [x] 1.3 Add a public plugin-host diagnostic hook.

## 2. Settings and activation

- [x] 2.1 Extend vault settings with `plugins.enabled`, warnings, writing, and selection preservation; verify tests.
- [x] 2.2 Activate only consented local plugins and attach loading diagnostics; verify rendering and failure isolation.

## 3. UI flows

- [x] 3.1 List local plugins with state and capabilities, off by default.
- [x] 3.2 Add consent enable, disable, install, remove, and diagnostics flows; verify UI tests.
- [x] 3.3 Confirm per-vault enablement and restart-free removal of contributions.

## 4. Documentation and verification

- [x] 4.1 Add the user guide, developer authoring guide, compatibility policy, and privilege warning; update indexes and the changelog.
- [x] 4.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, `hatch run docs`, and `openspec validate add-local-plugin-loading --strict`.

## Workflow follow-up

- Sync the `local-plugins` and `plugin-preferences` deltas, then archive.
- Update the hidden masterplan to mark this change done and the roadmap complete.
