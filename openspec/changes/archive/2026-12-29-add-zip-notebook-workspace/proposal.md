# Proposal

## Why

Users want a notebook that is a single portable file and still edits live with the same pages, links, resources, search, and recovery behavior as a folder notebook. A standard ZIP is transparent to operating systems and archive tools, supports random access through its central directory, and can be rewritten atomically while remaining the single source of truth.

## What Changes

- Add `.zip` notebooks as a first-class workspace kind alongside folder notebooks. A single `Open Notebook…`/`New Notebook…` action opens a parented HIG boxed-list chooser with localized `Folder…` and `ZIP Notebook…` options before the native picker; creating a new `.zip` never overwrites an existing path. Existing `.zip` notebooks also open through the recent picker, CLI, and second-instance path flow.
- Keep the ZIP layout strict at the archive root (matching a folder notebook's root entries) without auto-unwrapping a single wrapper folder, and do not register OS-wide `.zip` associations.
- Implement a host-only ZIP container codec with **Zip64 read and write from the start**, standard store/deflate entries, UTF-8 names, metadata preservation, strict path/size rejection for unsafe or unsupported entries, and raw preservation of valid unknown or unmanaged entries.
- Implement a `ZipStorageAdapter` behind the existing `StorageAdapter` port so the isomorphic core scans, searches, links, tasks, configuration, resources, and reconciliation without folder-specific changes.
- Keep the ZIP as the single source of truth with **full-archive rewrite per logical mutation**: reads decompress only requested entries, mutations are grouped per operation, and each commit writes a sibling temporary file with `fsync` before atomically replacing the archive. Unchanged entries are copied as raw compressed records instead of being recompressed; incremental append updates are out of scope.
- Add a hidden writer-lock sidecar next to the archive (cooperative between Cartapacio processes, recovered when stale) plus external archive fingerprint checks. Clean external changes trigger debounced reconcile; saving with dirty edits after an external archive change surfaces a strict conflict instead of overwriting or auto-rebasing.
- Generalize the host from concrete `NodeStorageAdapter(root)` assumptions to a workspace storage descriptor used by the GUI service, background scan/search/task jobs, watcher, asset protocol, system opener, recents, index cache, and recovery snapshots.
- Serve archive images through the existing hardened asset protocol via the workspace adapter, and open archive resources with the system handler by extracting validated bytes to a private managed temporary file cleaned on workspace close/app quit with a 24-hour TTL sweep for crash leftovers.
- Integrate with the single notebook-scoped `trash` plugin from the prerequisite change: when active, commit Trash snapshots/deletions/restores inside the archive atomically under `.cartapacio/trash/`; when inactive, write no persistent Trash entries and use memory-only Undo toast semantics with the same archive commits.
- Keep folder notebooks, MCP behavior (folder-only), and OS file associations unchanged. Encryption and password-protected ZIPs are explicitly deferred and rejected with a clear diagnostic. MCP support for `.zip` roots is a separate follow-up change.

## Capabilities

### New Capabilities

- `notebook-archive`: single-file ZIP notebook container semantics, strict root layout, Zip64 codec, live-editing storage adapter, full-rewrite atomic commits, sidecar locking, strict external conflicts, archive watcher, path/size safety, HIG archive chooser/new flow, temporary extraction cleanup, and archive-backed asset handling.

### Modified Capabilities

- `notebook-workspace`: opening, validating, creating, and discovering pages in `.zip` notebooks alongside folder notebooks; folder-note layout applies to archive entries; CLI and second-instance activation accept archive files.
- `notebook-interface`: open/new dialogs accept folders or `.zip` files, recent notebooks show archive names and paths, and open feedback covers both workspace kinds.
- `notebook-configuration`: new `.zip` notebooks receive the same default `cartapacio.toml` initialization and existing archives open without creating configuration.
- `page-resources`: archive-backed resource listing, mutation, image serving, and system-handler opening validate through the workspace storage adapter rather than direct filesystem containment only.

## Impact

- Core: pure reserved-path and archive-format contracts where shared; workspace metadata/identity model; capability-aware storage expectations.
- Electron host: new ZIP codec and storage adapter, workspace storage factory and identity, `NotebookService`, job runner inputs, watcher, dialogs/lifecycle path validation, asset protocol, opener, Trash store, index/recovery/state keys, and tests.
- Renderer: open/new notebook dialogs, recent picker labels/paths, and localized error/loading states for archive workspaces.
- Persistence and security: standard ZIP files remain inspectable with OS tools; `.cartapacio/` remains reserved inside archives; global `.zip` file associations are not registered; MCP remains directory-only until the follow-up change.
- Documentation and tests: new `notebook-archive` spec, updated workspace/interface/configuration/resources specs, Zip64 and malformed-archive fixtures, atomicity/conflict/locking tests, and documentation notebook updates.
