# Tasks

## 1. Settings model and loader

- [x] 1.1 Move `Appearance` to a GTK-free module and re-export it from `settings.py`; verify existing imports and tests still pass.
- [x] 1.2 Add `VaultSettingsFile` with schema validation, typed warnings, safe defaults, and appearance parsing; verify unit tests cover missing, valid, malformed, unsupported, and invalid files.
- [x] 1.3 Add merge-based writes that preserve unknown keys and never add app-only or high-churn keys; verify round-trip tests.
- [x] 1.4 Extend the GTK-free import-boundary test with the new module; verify `gi` is not loaded.

## 2. Window integration

- [x] 2.1 Load vault settings when a vault opens, store the result, and expose the effective appearance; verify UI tests see the override.
- [x] 2.2 Apply the effective appearance through the style manager and keep the app default when Preferences changes; verify the override still wins.
- [x] 2.3 Show a readable toast for invalid settings and still load the vault; verify the UI test observes the warning.
- [x] 2.4 Verify resizing the window and expanding sections do not create or rewrite `cartapacio.yaml`.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation for the file, precedence, warnings, and app-only settings; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-vault-settings --strict`.

## Workflow follow-up

- Sync the `vault-settings` and `preferences` deltas, then archive the change.
- Add the user-visible settings behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark vault settings done and point at
  `add-plugin-preferences`.
