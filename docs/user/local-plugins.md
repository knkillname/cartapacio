# 🔌 Local plugins

:::{admonition} ⚡ TL;DR
You can install a plugin once for your user from the **Wiki Folder Settings**
dialog. Local plugins are always off until you review their identity,
capabilities, and privilege model and explicitly enable them for one vault.
:::

## 📁 Where plugins live

Cartapacio looks for local plugins in one per-user folder:

```text
$XDG_DATA_HOME/cartapacio/plugins
```

When `XDG_DATA_HOME` is not set, that is
`~/.local/share/cartapacio/plugins`. Each plugin is a directory containing a
`plugin.yaml` manifest and a Python entry module.

Cartapacio does not use Python entry points, installed packages, a marketplace,
or network installation.

## 📥 Installing and enabling

1. Open the main menu and choose **Wiki Folder Settings**.
2. In **Local Plugins**, choose **Install…** and select a plugin folder.
3. The plugin appears with its version, API version, and capabilities, and stays
   **Off**.
4. Turn the switch on and review the consent dialog.
5. Choose **Enable** to activate it for this vault.

The consent dialog names the plugin, author, version, capabilities, and the fact
that the plugin **runs in-process with the same privileges as Cartapacio**.
Only enable plugins you trust.

:::{admonition} 🔐 No process sandbox yet
A local plugin is ordinary in-process code. It can do anything the application
can do. A sandboxed runtime is a future tier and is not part of this release.
:::

## 🗂️ Per-vault choices

Installing a plugin once makes it visible to every vault. Enabling it affects
only the current vault. The choice is stored in that vault's `cartapacio.yaml`
under `plugins.enabled`, while the plugin code stays in the per-user folder.

## 🗑️ Removing a plugin

Use the trash button on a local plugin row. Removing an enabled plugin disables
it for the current vault, deletes its folder, and removes its contributions.

## ⚠️ When something is wrong

An invalid manifest, an incompatible API version, a duplicate identifier, an
unknown capability, or an import error marks the plugin unavailable and adds a
readable error to the existing **Plugin Errors** diagnostics. A plugin that
fails while rendering shows the normal inline warning and the rest of the page
still renders.
