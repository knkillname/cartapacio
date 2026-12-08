# Design

## Context

See `proposal.md`. The vault settings file already parses a version and an
appearance override. The plugin kernel owns the built-in registry and builds a
host from a static tuple. The preview view owns one renderer built from that
host, so changing plugin state needs a way to replace the renderer without
recreating the window.

## Goals / Non-Goals

**Goals:**

- Keep plugin enablement in the visible vault file.
- Make toggling immediate and restart-free.
- Keep the surface honest about what each plugin is and what a failure means.
- Preserve unknown YAML keys and keep the loader non-fatal.

**Non-Goals:**

- Installing or removing third-party plugins.
- Per-plugin option forms.
- A global plugin manager.
- Sandboxing local plugins.

## Decisions

### 1. Store only disabled identifiers

`plugins.disabled` is a list of plugin IDs. An absent list means every built-in
plugin is enabled, which matches the default and keeps the file small. The
settings model exposes a `frozenset[str]` so membership checks are cheap and
deduplication is automatic.

Alternative: store an enabled list. Rejected because adding a new built-in in a
future release would silently leave it off for existing vaults.

### 2. Replace the preview host

`BuiltInPlugins.host(disabled)` filters its static tuple and returns a new
`PluginHost`. `PreviewView.set_plugin_host(host)` swaps the host and rebuilds the
renderer. The window calls it after loading settings and after a switch changes,
then refreshes the current page.

Alternative: mutate the existing host. Rejected because hosts are deterministic
registries; a fresh host is simpler to reason about and test.

### 3. One dialog with switches and a diagnostics row

`VaultSettingsDialog` is an `Adw.PreferencesDialog` built beside the existing
Preferences dialog. Each plugin becomes an `Adw.SwitchRow` whose subtitle carries
version, API version, capabilities, and status. A diagnostics row opens an
`Adw.AlertDialog` with the current host diagnostics.

The dialog is built on demand, so it never holds stale plugin descriptions.

### 4. Write through the existing vault settings file

`VaultSettingsFile.write_disabled_plugins()` merges the list into the existing
`plugins` mapping and keeps unknown subkeys. An empty list removes the `disabled`
key; an empty `plugins` mapping is removed so the file stays tidy.

### 5. Unknown IDs are ignored by the host, not treated as fatal

A disabled identifier that no built-in plugin claims is kept in the file for
portability but does not affect rendering. This avoids deleting a setting when a
plugin is temporarily missing. Type errors are warnings from the loader.

## Risks / Trade-offs

- [A switch toggles the wrong plugin] → Use the manifest identifier as the row
  key and test two plugins with different IDs.
- [The preview keeps a stale renderer] → Replace the host and refresh explicitly;
  test the rendered preview after toggling.
- [Unknown IDs accumulate] → Keep them for portability and document that they are
  ignored.
- [The dialog becomes a second Preferences] → Title it "Wiki Folder Settings" and
  keep it scoped to the open vault.
- [Plugin errors are hard to find] → Surface the diagnostics count in the dialog
  and provide an empty state.
