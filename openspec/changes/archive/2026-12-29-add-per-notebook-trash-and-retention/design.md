# Design

## Context

See `proposal.md` — Why. Today `TrashStore` writes version-1 `meta.conf` files and payload copies under the app data root (`data/trash/entries/<id>/`), `NotebookService` lists and empties that single app-wide store, `RelPath` intentionally rejects hidden segments, and first-party shell plugins are compile-time descriptors with static registry rows, boolean app preferences, and `[plugins]` notebook overrides. The next change adds ZIP archive workspaces, so the Trash contract must not be folder-specific. The HIG snapshot under `tmp/developer.gnome.org-hig/` guides conditional menu items, static settings rows, disabled controls, silent automatic maintenance, and modal presentation.

## Goals / Non-Goals

**Goals:**

- Make Trash a compiled, default-on, notebook-scoped `trash` plugin that owns its menu item, dialog, hidden per-notebook storage, and retention settings.
- Preserve safe deletion: persistent Trash and restorable entries when active; explicit in-memory Undo toast only when inactive, with no persistent Trash writes.
- Keep existing hidden Trash entries intact but hidden while the plugin is inactive and restore visibility on re-enable.
- Migrate matching legacy app-data entries safely and idempotently without deleting orphan data.
- Support only the discrete retention periods `1h`, `1d`, `3d`, `7d`, `14d`, and `30d`; absent means off; expire by age, silently, on open and at most every 30 minutes while open.
- Keep the core isomorphic and keep hidden reserved paths outside the user-addressable `RelPath`/`StorageAdapter` contract.
- Make Trash IPC/dialog/MCP workspace-scoped and plugin-gated.

**Non-Goals:**

- Using OS desktop Trash (freedesktop, Recycle Bin, macOS Trash).
- Changing the version-1 `meta.conf` or payload byte format.
- Implementing the ZIP archive backend (owned by `add-zip-notebook-workspace`), encryption, or MCP archive roots.
- Automatic retention for notebooks that are not open.
- Runtime-loading Trash UI or plugin rows dynamically; plugin registration and settings rows are compile-time and static.
- Blocking confirmation dialogs for deletion when the Trash plugin is inactive; Undo toast is the HIG alternative.

## Decisions

### 1. Separate the reserved Trash area from user-addressable storage

Introduce a host-level `NotebookTrashStore` interface (list/load/read payload/persist/remove/empty) backed by a reserved-area storage contract. The folder implementation maps it to `<root>/.cartapacio/trash/entries/<id>/`; the upcoming ZIP implementation maps the same prefix to archive entries. `RelPath` and core `StorageAdapter` remain unchanged and continue rejecting hidden segments and `.cartapacio/` paths, so page, resource, link, and config operations cannot address reserved Trash data.

Alternative considered: teach `RelPath`/`StorageAdapter` to allow hidden internal paths. Rejected because it widens the user-addressable path surface and would leak an internal namespace into every core module.

### 2. One compile-time notebook-scoped `trash` plugin with a static settings row

Register a single `trash` plugin in the compiled `SHELL_PLUGINS` registry as notebook-scoped, enabled by default, localized, and without a separate retention plugin. Its activation resolves through `resolveNotebookSettings` using global preferences and `[plugins] trash = true|false` overrides.

Consistent with existing plugin semantics and the HIG, Notebook Settings always displays the generated `trash` plugin switch row because plugin registration is static; activation cannot add or remove plugin rows at runtime. When the plugin is inactive:

- the primary-menu `Trash` item, Trash dialog, shortcuts, and other Trash entry points are absent (the menu item is omitted, not left as a dead command);
- new deletions do not write `.cartapacio/trash/`;
- automatic retention stops;
- existing hidden `.cartapacio/trash/` data stays untouched and is re-exposed when the plugin is re-enabled;
- retention settings controls are hidden under the inactive plugin row while stored config remains intact.

When no notebook is open, there is no `Trash` menu item and no Notebook Settings dialog, so no Trash surface appears.

### 3. Plugin-gated deletion: persistent Trash vs memory-only Undo

When the active notebook's `trash` plugin is active, deletion persists the exact snapshot into `.cartapacio/trash/entries/<id>/` before removing files; persistence failure aborts deletion, and toast Undo restores bytes and removes the persistent entry. The metadata/payload format remains version 1.

When the plugin is inactive, delete operations skip Trash persistence, remove files, and return the existing toast snapshot structure without a persistent Trash id. The renderer keeps that snapshot only for the lifetime of the `Page deleted` / `Resource deleted` toast; Undo restores exact bytes if still visible, while dismissing/expiring the toast discards the snapshot permanently. This satisfies the HIG preference for Undo on destructive actions without leaving hidden persistent copies. Archive workspaces later commit file removal/restoration atomically using the same branch.

Alternative considered: permanently delete with a blocking confirmation dialog when inactive. Rejected in favor of the existing Undo toast pattern and lower friction.

### 4. Discrete retention configuration and pure policy

Extend the core config parser with an optional `[trash]` table containing `retention` equal to one of the string tokens `1h`, `1d`, `3d`, `7d`, `14d`, or `30d`. Absent means off (no automatic emptying). Invalid values (`0`, numbers, unknown tokens, other strings) produce a per-key diagnostic while valid settings survive. Add a format-preserving edit operation that adds/updates `retention = "..."` when enabled or removes the key when disabled, preserving comments, unknown keys, and unrelated sections.

A pure core policy maps tokens to durations and computes expired entry ids from `(entries, retention, now)`: entries with `now - deletedAt > duration` expire. The scheduler runs a check when a workspace opens and at most once every 30 minutes while it remains open. The 30-minute interval is twice the shortest allowed period (Nyquist sampling bound for the 1-hour option) and also bounds latency for longer periods; checks with nothing expired perform no file mutation or archive rewrite. Runs are serialized with workspace mutations, skipped when the plugin is inactive or retention is absent, and errors leave entries intact with a concise non-fatal toast. Routine expirations produce no toast, banner, or system notification; only failures notify.

### 5. HIG switch + drop-down settings control

Under the generated `trash` plugin row, Notebook Settings renders:

- Switch label: localized `Automatic Trash Emptying`.
- Drop-down label: localized `Empty Trash after`, with localized options `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, `30 days`.
- When the stored value is absent, the switch is off and the drop-down is insensitive. Turning the switch on stores and shows `30d` / `30 days` by default. Choosing another option writes its token. Turning the switch off removes the `[trash] retention` key and makes the drop-down insensitive again.
- While the `trash` plugin is inactive, both retention controls are hidden and the stored value is preserved.
- Controls follow HIG keyboard/accessibility rules, sentence capitalization for settings labels/items, disabled styling instead of error clicks, and localized catalogs.

### 6. Legacy migration, workspace scoping, and MCP gating

`src/core/storage/trash.ts` remains the authority for metadata serialization, parsing, and restore planning. Migration runs only when a folder workspace opens with the `trash` plugin active: for each legacy entry matching the canonical notebook root, copy metadata and payload into `.cartapacio/trash/entries/`, verify, then remove the legacy directory. Existing targets make migration idempotent; failures keep the legacy entry and emit a non-fatal notice; orphan entries for missing notebooks remain untouched in app data; inactive plugins defer migration without writing hidden Trash files.

`trash:list`, `trash:delete`, and `trash:empty` become workspace-authorized like `trash:restore`; the dialog lists only the active notebook's entries and is unavailable without an active notebook/plugin. MCP Trash tools resolve the authorized workspace, require its `trash` plugin to be active (otherwise return a structured plugin-inactive error), reject cross-workspace entry ids, and read/write only that workspace's hidden Trash subtree.

### Component relationships

```mermaid
classDiagram
  class NotebookService {
    +openWorkspace()
    +deletePage()
    +deleteResource()
    +runTrashRetention()
  }
  class TrashPluginActivation {
    +isActive(workspace)
  }
  class NotebookTrashStore {
    <<interface>>
    +list()
    +load(id)
    +readPayload(id, path)
    +persistPage(...)
    +persistResource(...)
    +remove(id)
    +empty()
  }
  class ReservedTrashArea {
    <<interface>>
    +read(rel)
    +writeAtomic(rel, bytes)
    +list(rel)
    +removeTree(rel)
  }
  class FolderReservedTrashArea
  class ArchiveReservedTrashArea
  class InMemoryUndoSnapshot
  class TrashRetentionPolicy {
    +expiredEntryIds(entries, token, now)
  }
  class TrashRetentionScheduler {
    -lastRunByWorkspace
    +scheduleOnOpen(workspace)
    +maybeRunEvery30Minutes(workspace)
  }
  class LegacyTrashMigrator {
    +migrateForWorkspace(root)
  }
  class TrashConfig {
    +retentionToken
    +diagnostics
  }

  NotebookService --> TrashPluginActivation
  NotebookService --> NotebookTrashStore
  NotebookService --> InMemoryUndoSnapshot
  NotebookService --> TrashRetentionScheduler
  NotebookService --> LegacyTrashMigrator
  NotebookTrashStore --> ReservedTrashArea
  FolderReservedTrashArea ..|> ReservedTrashArea
  ArchiveReservedTrashArea ..|> ReservedTrashArea
  TrashRetentionScheduler --> TrashRetentionPolicy
  TrashRetentionScheduler --> TrashConfig
```

`NotebookTrashStore` depends on the reserved-area abstraction (dependency inversion), folder and archive backends share the metadata codec and restore rules (DRY), the plugin gates the deletion use case at one point, and retention depends only on a pure policy (KISS).

### Deletion, migration, and retention flow

```mermaid
sequenceDiagram
  participant UI as Renderer
  participant Svc as NotebookService
  participant Gate as Trash Plugin Activation
  participant WS as WorkspaceTrashStore
  participant Legacy as Legacy App-Data Trash

  UI->>Svc: openNotebook(root)
  Svc->>Gate: resolve [plugins] trash + settings
  alt Trash plugin active
    Svc->>Legacy: read matching entries
    Svc->>WS: verify/write matching entries
    WS->>WS: write .cartapacio/trash/...
    Svc->>Legacy: remove verified copies
    Svc->>Svc: schedule retention (open + 30 min)
    Svc->>WS: remove expired entries (> token duration)
  else Trash plugin inactive
    Svc->>Svc: defer migration, hide Trash surfaces, skip retention
  end

  UI->>Svc: deletePage(workspaceId, page)
  Svc->>Gate: isActive?
  alt active
    Svc->>WS: persist exact snapshot
    Svc->>Svc: remove page files
    Svc-->>UI: toast + persistent trashId
  else inactive
    Svc->>Svc: remove page files, no Trash write
    Svc-->>UI: toast + memory-only Undo snapshot
  end

  UI->>Svc: restoreDeleted / restoreTrashEntry
  alt toast memory undo
    Svc->>Svc: restore exact bytes from snapshot
  else persistent Trash restore
    Svc->>WS: recreate files and remove entry
  end
```

## Risks / Trade-offs

- [Disabling Trash makes post-toast deletions unrecoverable] → Deletion remains immediate with an Undo toast while visible; HIG treats Undo as the alternative to blocking confirmation; docs explain that disabling Trash disables persistent recovery and preserves existing hidden entries.
- [Trash data now lives inside notebooks and travels with copies] → Document hidden `.cartapacio/trash`; exclude it from all scanning/resource/link/search surfaces; emptying Trash removes it.
- [Discrete retention tokens differ from arbitrary day counts] → Validate only the six tokens with per-key diagnostics; absent defaults off; invalid values fall back safely without modifying the file.
- [Automatic expiration can delete data permanently] → Default off; plugin and switch must be active; age-based thresholds; successful cleanup is silent per HIG; failures keep entries and show a concise non-fatal toast.
- [Nyquist 30-minute checks can lag expiration by up to 30 minutes] → Acceptable bounded latency; no writes occur when nothing is expired; injected-clock tests verify cadence and expiration boundaries.
- [Migration crash between copy and legacy removal] → Copy-then-verify-then-remove with idempotent target detection; failures keep legacy entry; orphan entries remain in app data.
- [Future archive backend rewrites the whole container for Trash mutations] → Batch/transaction-friendly store operations let the archive adapter combine snapshot and removal in one atomic commit.
- [Downgrade compatibility] → Migrated entries live in hidden `.cartapacio/trash`; older builds ignore hidden content, so downgrading hides but does not destroy migrated entries.

## Migration Plan

1. Add pure config/plugin/policy support for the `[trash] retention` tokens, `trash` plugin descriptor, and format-preserving edit commands with unit tests.
2. Add the reserved-area contract, notebook-local Trash store, plugin-gated delete/undo branch, and legacy migrator; keep the app-data store reader until migration coverage is complete.
3. Switch service, IPC handlers, renderer Trash menu/dialog, and MCP Trash tools to workspace-scoped plugin-gated operations.
4. Add the 30-minute retention scheduler and lifecycle cleanup; wire the Notebook Settings switch/drop-down and localized strings.
5. Run migration, plugin-disable, retention-cadence, and rollback/failure tests, strict verification, and documentation updates before archiving.
