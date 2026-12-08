# Tasks

## 1. Settings and host selection

- [x] 1.1 Extend `VaultSettings` and the loader with `plugins.disabled`, tolerant parsing, and warnings; verify unit tests for defaults, valid entries, malformed sections, and non-string entries.
- [x] 1.2 Add merge-based writes for the disabled list that keep unknown plugin subkeys and remove empty sections; verify round-trip tests.
- [x] 1.3 Add `BuiltInPlugins.host(disabled)` filtering; verify a disabled plugin is absent and the rest stay active.
- [x] 1.4 Add `PreviewView.set_plugin_host` and verify the renderer uses the replacement host.

## 2. Wiki Folder Settings surface

- [x] 2.1 Add a Wiki Folder Settings action and dialog with accessible plugin switches and metadata; verify the UI test lists injected built-ins.
- [x] 2.2 Persist a switch change, rebuild the host, and refresh the preview; verify the UI test sees the change without a restart.
- [x] 2.3 Add the diagnostics row and empty state; verify the UI test shows a failure and the no-error message.
- [x] 2.4 Warn and continue when the plugin section is invalid; verify the vault opens with defaults.

## 3. Documentation and verification

- [x] 3.1 Add user and developer documentation for plugin switches, file format, and diagnostics; verify `hatch run docs`.
- [x] 3.2 Run `hatch check`, `hatch run oo`, `hatch test --cover`, and `openspec validate add-plugin-preferences --strict`.

## Workflow follow-up

- Sync the `plugin-preferences` delta, then archive the change.
- Add the user-visible plugin switch behavior to `CHANGELOG.md` under `Unreleased`.
- Update the hidden masterplan to mark preferences done and point at
  `add-equations-plugin`.
