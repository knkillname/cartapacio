# Proposal

## Why

The plugin kernel only loads plugins compiled into the application. Users need a
documented, per-user way to install a local plugin once and enable it explicitly
for each vault. Local plugins run in-process with application privileges, so the
defaults and consent flow must make that risk clear.

## What Changes

- Discover plugins from a documented per-user folder instead of entry points or
  system packages.
- Validate a manifest, the plugin API version, duplicate identifiers, entry
  points, and every declared capability.
- Keep every local plugin disabled until the reader consents per vault.
- Show a consent dialog naming the plugin, author, version, capabilities, and
  the in-process privilege model.
- Add install, remove, enable, disable, and diagnostics flows.
- Isolate manifest, import, activation, and rendering failures.
- Store the enabled local plugin list in `cartapacio.yaml`.
- Publish the API compatibility policy and an authoring guide.

## Capabilities

### New Capabilities

- `local-plugins`: Per-user plugin discovery, validation, installation,
  per-vault consent, activation, diagnostics, and removal.

### Modified Capabilities

- `plugin-preferences`: The per-vault selection also stores the enabled local plugin list.

## Impact

- `src/cartapacio/plugins/api.py`: manifest author and capability constants.
- `src/cartapacio/plugins/local.py`: repository, manifest parsing, and loader.
- `src/cartapacio/plugins/host.py`: a public diagnostic hook.
- `src/cartapacio/vaultsettings.py`: enabled plugin parsing and writing.
- `src/cartapacio/window.py`: discovery, consent, install/remove, and switches.
- Tests and documentation.
- No new dependency, no network install, and no process sandbox.
