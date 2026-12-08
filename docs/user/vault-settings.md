# ⚙️ Vault settings

:::{admonition} ⚡ TL;DR
A Wiki Folder can include a visible `cartapacio.yaml` file with deliberate
settings for that vault. The file can override the app-wide colour scheme. A
broken file never stops you from opening the vault; Cartapacio warns and uses
safe defaults.
:::

## 📄 The settings file

Create `cartapacio.yaml` at the top of the Wiki Folder:

```yaml
schema-version: 1
appearance: dark
```

| Key | Values | Meaning |
| --- | --- | --- |
| `schema-version` | `1` | Version of the settings format |
| `appearance` | `follow-system`, `light`, `dark` | Colour scheme for this vault |
| `plugins.disabled` | List of plugin identifiers | Built-in plugins switched off for this vault |

The file is yours to edit and version with the rest of the notes. Leave
`schema-version` in place so future Cartapacio versions can read the file
safely.

## 🧩 Turning plugins off

Open **Wiki Folder Settings** from the main menu to see the built-in plugins for
the current Wiki Folder. Each plugin has a switch, and its row shows the version,
plugin API version, capabilities, and whether it is on.

The switch writes the `plugins.disabled` list for you:

```yaml
schema-version: 1
plugins:
  disabled:
    - mermaid
```

Every built-in plugin starts enabled. Removing an identifier from the list turns
that plugin back on. The dialog also has a **Plugin Errors** row; open it to read
any plugin problem in plain language.

## 🎨 How appearance is chosen

1. If the vault file has an `appearance` value, that value wins.
2. Otherwise, Cartapacio uses the app-wide choice from Preferences.
3. With neither, Cartapacio follows the system.

Opening a vault does not change your app-wide default. If you later change the
app default in Preferences, a vault that overrides appearance keeps its own
choice.

## 🛟 When the file has a problem

Cartapacio opens the vault anyway and shows a short warning. It falls back to
safe defaults for the invalid part. Common cases include:

- The file is not valid YAML.
- `schema-version` is missing, invalid, or newer than this Cartapacio version.
- `appearance` is not one of the three supported values.

:::{admonition} 💡 Tip
If you are unsure about a change, fix one key at a time. The warning names the
problem and the vault opens after every attempt.
:::

## 🔒 What stays outside the vault

Window size, expanded sections, the last-opened Wiki Folder, and plugin install
paths stay in the application settings. Cartapacio does not write them into
`cartapacio.yaml`, so resizing the window does not create noisy edits in a file
you keep in version control.

:::{admonition} 📌 Remember
`cartapacio.yaml` is for deliberate choices you want to keep with the vault.
Everyday window state stays with the application.
:::
