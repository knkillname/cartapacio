# Design

## Context

See `proposal.md`. `CartapacioSettings` wraps GSettings and `CartapacioWindow`
applies the app-wide appearance at startup and from Preferences. The preview
already follows the Adwaita style manager, so a per-vault appearance override
only needs to change the style manager when a vault becomes active.

## Goals / Non-Goals

**Goals:**

- A small, GTK-free settings model that is easy to test.
- Safe fallback and a readable warning for every invalid file.
- A writer that preserves unknown keys.
- Clear precedence: vault override, then GSettings default.

**Non-Goals:**

- A UI for editing arbitrary YAML.
- Moving window geometry, expanded sections, last-vault, or plugin install paths
  into the vault.
- Comment-preserving round trips in this change.

## Decisions

### 1. Separate GTK-free module and shared appearance enum

`src/cartapacio/vault_settings.py` owns the file contract, loader, and writer.
`Appearance` moves to `src/cartapacio/appearance.py`; `settings.py` re-exports it
so existing imports keep working. The vault module never imports `gi`, which
keeps the loader testable in a plain Python process.

Alternative: extend `settings.py` with YAML handling. Rejected because it already
imports Gio and mixes app-wide storage with vault files.

### 2. Explicit load result with warnings

`VaultSettingsFile.load()` returns a `VaultSettingsLoad` containing the effective
settings and a tuple of `VaultSettingsWarning` values. A missing file is not a
warning. Malformed YAML, an unsupported schema version, an unreadable file, and
invalid fields each produce a typed warning while returning safe defaults.

Alternative: raise on invalid input. Rejected because a typo must never block a
vault.

### 3. Merge writes into the existing mapping

`VaultSettingsFile.write(values)` reads the current mapping when possible, merges
the supplied keys, and writes the whole mapping back with `schema-version`
first. Unknown keys survive. The writer never adds window geometry, expanded
sections, last-vault, or plugin install paths. PyYAML does not preserve
comments, so the change documents that limitation and avoids unnecessary writes.

Alternative: add `ruamel.yaml` for comment preservation. Deferred because this
change has no user-facing settings editor yet; the next plugin-preferences change
can revisit it if the writer becomes user-visible.

### 4. Apply appearance when the vault changes

The window loads the file in `set_vault`, stores the result, and computes the
effective appearance as the vault override or the GSettings default. Preferences
still stores the app default, but reapplying the effective appearance keeps the
vault override in force. A warning becomes an `Adw.Toast` after the vault loads.

Alternative: change the global GSettings value when a vault opens. Rejected
because opening a vault must not silently rewrite the user's app-wide default.

## Risks / Trade-offs

- [A bad vault file hides a setting] → Return safe defaults and a typed warning.
- [A writer drops unknown keys] → Read, merge, then write the whole mapping and
  cover it with a round-trip test.
- [Appearance precedence is confusing] → Document it and show the vault override
  in the user guide; keep the Preferences row labelled as the app default.
- [Comments disappear on write] → Avoid writing unless a setting changes and
  document the limitation.
- [The loader becomes GTK-dependent] → Import-boundary test for the module.
