# Proposal

## Why

Cartapacio keeps every preference in the application, so a vault cannot carry
deliberate choices such as its own colour scheme. A visible, versioned
`cartapacio.yaml` gives each vault a portable settings drawer while the app keeps
its defaults and high-churn state local.

## What Changes

- Add a schema-versioned `cartapacio.yaml` at the vault root.
- Read and validate it whenever a vault opens.
- Support a per-vault appearance override with the app-wide GSettings value as
  the default.
- Keep last-opened vault, window geometry, expanded sections, and future plugin
  install paths in GSettings.
- Warn and fall back safely when the file is missing, malformed, unsupported, or
  contains an invalid field.
- Write changes by merging into the existing YAML mapping so unknown keys
  survive.
- Document the file, precedence, and the settings that intentionally stay
  app-side.

## Capabilities

### New Capabilities

- `vault-settings`: The visible `cartapacio.yaml` contract, validation and
  fallback behavior, write preservation, and the split between vault overrides
  and app-only state.

### Modified Capabilities

- `preferences`: The appearance preference remains the app-wide default, but an
  open vault's `cartapacio.yaml` override takes precedence while that vault is
  active.

## Impact

- `src/cartapacio/vault_settings.py`: new GTK-free settings model, loader, and
  writer.
- `src/cartapacio/appearance.py`: shared appearance enum moved out of the GTK
  settings module.
- `src/cartapacio/settings.py`: re-export the shared enum.
- `src/cartapacio/window.py`: load vault settings, apply the effective
  appearance, and warn on invalid files.
- `tests/unit/test_vault_settings.py` and UI tests: defaults, overrides,
  invalid files, unknown keys, and no high-churn writes.
- User and developer documentation plus the changelog.
- No new runtime dependency; YAML parsing continues to use PyYAML.
