# ⚙️ Vault settings internals

:::{admonition} ⚡ TL;DR
`VaultSettingsFile` is the GTK-free loader and writer for a vault's visible
`cartapacio.yaml`. It returns typed warnings instead of raising, and merges
writes into the existing mapping.
:::

## 🧱 Module layout

| Module | Responsibility |
| --- | --- |
| `cartapacio.appearance` | Shared `Appearance` choices |
| `cartapacio.vaultsettings` | Schema constants, loader, warnings, and writer |
| `cartapacio.settings` | App-wide GSettings defaults |
| `cartapacio.window` | Applies the effective appearance, plugin selection, and warnings |

The vault settings module does not import GTK, so its contract is tested in a
plain Python process.

## 🔁 Load and write contract

`VaultSettingsFile.for_vault(root).load()` returns a `VaultSettingsLoad` with the
effective settings and a tuple of `VaultSettingsWarning` values. A missing file
is valid and produces no warning. Malformed YAML, an unsupported schema, an
unreadable file, and invalid fields produce warnings and safe defaults.

`write()` and `write_appearance()` read the existing mapping, merge the change,
and write the result atomically. Unknown keys survive. `write_disabled_plugins()`
does the same for `plugins.disabled` and keeps unknown plugin subkeys. The writer
never adds window geometry, expanded sections, the last-opened vault, or plugin
install paths.

The window rebuilds the preview host from `BuiltInPlugins.host(disabled)` after a
switch changes, then refreshes the current page. Plugin diagnostics come from the
active host.

PyYAML does not preserve comments. Avoid unnecessary writes, and treat comment
preservation as future work if a settings editor needs it.

## 🎨 Precedence

The window computes the effective appearance as the vault override when present,
then the GSettings default. Preferences still stores the app-wide default. The
vault override stays in force until the file changes or another vault opens.

## 🧪 Tests

```console
hatch test -- tests/unit/test_vault_settings.py tests/ui/test_vault_settings.py
```

:::{admonition} 📌 Remember
A broken settings file is a warning, not a lockout. Keep the vault readable.
:::
