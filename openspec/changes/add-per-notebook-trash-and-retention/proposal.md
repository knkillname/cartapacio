# Proposal

## Why

Cartapacio keeps deleted pages and resources in an app-wide Trash outside notebooks, so recoverable deletions do not travel with a notebook and the Trash grows indefinitely until the user empties it manually. Moving Trash into a reserved hidden area of each notebook workspace keeps recovery self-contained, and making Trash a compile-time notebook-scoped plugin with optional age-based expiration gives each notebook explicit control over retention without any background access to closed notebooks.

## What Changes

- **BREAKING:** Make Trash a compiled first-party notebook-scoped `trash` plugin enabled by default that owns the Trash menu item, dialog, persistent storage, and automatic expiration settings. Its Notebook Settings row is always present because plugin registration is static; enabling/disabling only changes activation state.
- **BREAKING:** When the active notebook has the `trash` plugin disabled, hide every Trash surface (menu item, dialog, shortcuts) and do not create persistent `.cartapacio/trash/` entries. Deletion removes files and offers Undo only from an in-memory snapshot while the toast remains visible; dismissing or expiring the toast discards the snapshot. Existing hidden Trash entries remain untouched and hidden until the plugin is re-enabled.
- Store persistent Trash per notebook inside a reserved hidden `.cartapacio/trash/entries/<id>/` subtree of the notebook workspace instead of the app-wide user-data Trash directory, reusing the version-1 `meta.conf` and payload layout.
- Scope Trash listing, restore, permanent deletion, and emptying to the active or authorized workspace while the plugin is active.
- Migrate matching legacy app-data Trash entries into a folder notebook when it opens with the plugin active, leaving entries whose source notebook no longer exists untouched in app data and deferring migration while the plugin is inactive.
- Make the reserved Trash subtree accessible only through internal storage paths, never through normal page, resource, link, or configuration paths.
- Add `[trash] retention` with discrete duration values `1h`, `1d`, `3d`, `7d`, `14d`, or `30d`; absent means automatic emptying is off (default). Invalid values produce per-key diagnostics without changing other settings.
- Add a HIG-localized Notebook Settings control under the `trash` plugin: an `Automatic Trash Emptying` switch and an `Empty Trash after` drop-down with localizable options such as `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, and `30 days`. Enabling with no stored period selects `30 days`; disabling removes the config key.
- Run age-based retention when a workspace opens and at most once every 30 minutes while it stays open (twice the shortest period), serialized with workspace mutations. Routine expiration is silent; failures are non-fatal notices that keep entries intact.
- Update MCP Trash operations to operate on the authorized workspace's per-notebook Trash when the plugin is active and return structured plugin-inactive errors otherwise.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `notebook-trash`: plugin-gated per-notebook hidden Trash storage, workspace-scoped operations, legacy migration, in-memory deletion undo when inactive, and discrete-duration retention semantics.
- `shell-plugins`: built-in `trash` plugin descriptor, default enablement, activation behavior, static settings row, and localized identity.
- `notebook-configuration`: `[trash] retention` parsing, validation, format-preserving edits, and the switch/drop-down Notebook Settings controls.
- `mcp-server`: plugin-gated Trash tools scoped to the authorized workspace's internal Trash.
- `note-management`: page deletion persists to notebook Trash only when the `trash` plugin is active; otherwise Undo is memory-only until the toast closes.
- `page-resources`: resource deletion follows the same plugin-gated persistence and memory-only Undo semantics.
- `notebook-interface`: the primary-menu `Trash` item appears only while a notebook is open with the `trash` plugin active.

## Impact

- Core: `src/core/storage/trash.ts`, reserved-path constants and codecs, retention duration parsing/policy, `src/core/features/`, `src/core/config/toml.ts`, `src/core/config/edit.ts`, and shared settings/feature/model DTOs.
- Electron host: Trash storage implementation, plugin-gated `NotebookService` delete/restore/undo flows, workspace lifecycle/open hooks, Trash IPC handlers, 30-minute retention scheduling, legacy migration, and MCP service wiring.
- Renderer: conditional Trash menu/dialog, plugin-gated toast undo data handling, Notebook Settings switch/drop-down controls, and localized strings in all shipped catalogs.
- Persistence and compatibility: existing app-data Trash entries are read and migrated when their folder notebook opens with the plugin active; existing `.cartapacio/trash` data survives disabling/re-enabling; orphan entries remain in app data; hidden paths stay excluded from user-addressable paths.
- Documentation and tests: delta specs above, user guide/settings documentation, unit, integration, MCP, component, and E2E coverage.
