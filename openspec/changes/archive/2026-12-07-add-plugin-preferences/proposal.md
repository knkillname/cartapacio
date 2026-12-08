# Proposal

## Why

The plugin kernel can host built-in plugins, but there is no way to see them,
turn them off for one vault, or explain a failure. Plugin state must travel with
the vault so the same page set can use different tools on different machines.

## What Changes

- Extend `cartapacio.yaml` with a `plugins.disabled` list.
- Treat every built-in plugin as enabled unless the vault disables it.
- Add a Wiki Folder Settings dialog that lists plugin name, version, API version,
  capabilities, and status with an on/off switch.
- Rebuild the preview host and refresh the current page when a switch changes.
- Add a diagnostics view for plugin registration and runtime errors.
- Warn and fall back safely when the plugin section or an entry is invalid.
- Keep the surface keyboard reachable and labelled for screen readers.

## Capabilities

### New Capabilities

- `plugin-preferences`: Per-vault plugin enablement, the settings surface, and
  readable diagnostics for built-in plugins.

### Modified Capabilities

None. The vault settings file already preserves unknown keys and is extended by
this change without altering its existing appearance behavior.

## Impact

- `src/cartapacio/vault_settings.py`: parse and write `plugins.disabled`.
- `src/cartapacio/plugins/builtin.py`: build a host filtered by disabled IDs.
- `src/cartapacio/preview/view.py`: allow replacing the plugin host at runtime.
- `src/cartapacio/window.py`: load the plugin selection, add the settings action,
  dialog, switches, and diagnostics.
- Tests for defaults, persistence, unknown IDs, host refresh, and the UI.
- User and developer documentation plus the changelog.
- No new dependency.
