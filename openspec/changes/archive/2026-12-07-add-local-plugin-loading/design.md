# Design

## Context

See `proposal.md`. `PluginManifest` and `Plugin` already describe identity and
contributions. `PluginHost` rejects duplicate identifiers and incompatible API
versions, and catches contribution failures. `VaultSettings` stores
`plugins.disabled` for built-ins. The vault settings dialog lists built-ins.

## Goals / Non-Goals

**Goals:**

- One documented per-user plugin folder and one manifest format.
- Validation before activation and readable diagnostics.
- Disabled by default with explicit per-vault consent.
- Install and remove without package managers or network access.

**Non-Goals:**

- A marketplace, automatic updates, entry points, or network install.
- A process sandbox.
- Reloading plugin code without an application restart.

## Decisions

### 1. Plugin directory shape

Each plugin is a directory under the per-user folder:

```text
<plugin-id>/
  plugin.yaml
  plugin.py
```

`plugin.yaml` carries `id`, `name`, `author`, `version`, `api-version`,
`description`, `entry`, and `capabilities`. The default root is
`$XDG_DATA_HOME/cartapacio/plugins` (or `~/.local/share/cartapacio/plugins`).
Tests inject a temporary root.

`plugin.py` exposes a `PLUGIN` object matching the `Plugin` contract. Loading
uses `importlib.util.spec_from_file_location` with a private module name; no
entry points or installed packages are consulted.

### 2. Validation is explicit

`LocalPluginRepository.discover()` scans direct child directories in sorted
order, parses each manifest, and returns records with either a plugin or a
diagnostic. Duplicate identifiers keep the first record. `load` validates:

- required non-empty fields and a safe identifier,
- `api-version == PLUGIN_API_VERSION`,
- an `entry` path that stays inside the plugin directory,
- known capabilities,
- every contribution covered by a declared capability,
- a `Plugin` whose manifest matches the file.

A record with any problem is unavailable and contributes no plugin.

### 3. Capabilities are a fixed vocabulary

`PLUGIN_CAPABILITIES` maps labels to contribution attributes:
`fenced-blocks`, `widget-fences`, `html-classes`, `link-decorators`,
`heading-decorators`, `document-decorators`, `metadata-fields`,
`index-providers`, `styles`, and `panels`. A plugin may declare extra known
capabilities, but every non-empty contribution requires its capability.

### 4. Settings store enabled local identifiers

`VaultSettings` gains `enabled_plugins`. The loader reads `plugins.enabled` with
the same warning behavior as `plugins.disabled`; the writer preserves unknown
settings keys. Built-ins keep their disabled-only semantics. Local plugins need
both membership in `enabled_plugins` and absence from `disabled_plugins`.

### 5. Consent is a per-vault dialog

Toggling a local plugin on opens an `Adw.AlertDialog` with the name, author,
version, capabilities, and an in-process privilege warning. Cancel resets the
switch without writing settings. Enable persists the identifier and rebuilds
the host. Toggling off removes it immediately.

### 6. Install and remove

Install chooses a plugin directory, validates its manifest, then copies it to
`<root>/<id>` through a temporary directory. Remove deletes the plugin directory
after it has been disabled. Both operations rebuild the host and the settings
list.

### 7. Failure isolation

Manifest and import failures become `PluginDiagnostic` values; activation is
skipped. Contribution failures keep using the existing inline warning. A public
`PluginHost.add_diagnostic` lets the window attach local-loading diagnostics to
the same surface.

## Risks / Trade-offs

- [Local plugins run with full process privileges] → Disabled by default,
  explicit consent, a documented warning, and a future sandbox tier.
- [A broken plugin directory spams settings] → One diagnostic per plugin and a
  stable discovery order.
- [Enabling writes settings on every toggle] → Only the two plugin lists change;
  unknown keys are preserved.
- [Removing a plugin that a vault enabled] → Disable before removal and rebuild
  the host.
