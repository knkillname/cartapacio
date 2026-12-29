# Tasks

## 1. ZIP container codec with Zip64 and safety validation

- [x] 1.1 Implement host-only ZIP container parsing and writing for store/deflate entries, local headers, central directory, data descriptors, UTF-8 names, CRC32, external attributes, and extended timestamps; verify round-trip tests and independent standard-tool fixtures.
- [x] 1.2 Add Zip64 read/write fields and EOCD64 records for large entries, offsets, and entry counts; verify synthetic boundary tests above classic 4 GiB offsets and 65,535 entries plus normal-archive round-trips.
- [x] 1.3 Implement path and archive safety validation rejecting absolute/traversal/backslash/NUL names, invalid UTF-8, duplicate/case-colliding names, symlink/special entries, encrypted/unsupported methods, CRC/size mismatches, and decompression bombs/limits; verify malformed and adversarial fixture tests fail without writes or unbounded memory.
- [x] 1.4 Implement raw compressed-payload copying for unchanged entries and re-encoding for changed entries while preserving unknown entries, comments, extra fields, attributes, and methods; verify tests assert unchanged compressed bytes/compression methods, unknown-entry preservation, data-descriptor handling, and large-asset commits.

## 2. ZIP storage adapter, commits, locking, and internal Trash

- [x] 2.1 Implement `ZipStorageAdapter` over the central-directory index with lazy reads, staged overlay, stat/listDir directory synthesis, read/write/mkdir/rename/remove/removeTree/copyFile/hash/baseline, truthful capabilities, and maxBytes read limits; verify shared adapter contract tests and zip-specific semantics pass.
- [x] 2.2 Implement the exclusive archive writer lock sidecar with token/PID/lease, stale-lock recovery, archive fingerprint tracking, and release on close/quit/failed open; verify tests for concurrent writers, dead-process recovery, stale fingerprint rejection, and lock cleanup.
- [x] 2.3 Implement atomic archive commit (sibling temp, bounded archive build, fsync, lock and fingerprint rechecks, rename, parent fsync where supported, mode preservation, cleanup) and grouped storage transactions (`withStorageTransaction`/`runTransaction`); verify failure-injection tests leave the previous archive intact, unchanged entries are raw-copied, and multi-write operations produce one commit.
- [x] 2.4 Implement the archive reserved-area backend for `.cartapacio/trash/` and integrate the single notebook-scoped `trash` plugin so active-plugin deletion/restore/permanent-delete/empty/retention batches commit atomically, inactive-plugin deletion writes no Trash entries and restores only from in-memory toast snapshots, and existing hidden Trash entries survive saves while disabled; verify archive Trash/plugin scenarios, failed-commit preservation, hidden-path exclusion, and Trash travel with a copied archive.

## 3. Workspace factory and host integration

- [x] 3.1 Introduce workspace descriptors, storage factory, and handles separating folder and archive creation/opening, and refactor `NotebookService`, `ActiveWorkspace`, `createActiveWorkspace`, and path validation to use them; verify folder regression tests and archive open/validation/identity tests pass.
- [x] 3.2 Update recents, last-page state, index cache, recovery identity, and archive display name (`rootName` from ZIP filename without `.zip`) while preserving existing folder cache keys; verify state/recents/presentation tests for folder and archive workspaces.
- [x] 3.3 Update `job-core` scan/search/tasks jobs to consume a serializable workspace descriptor and open read-only folder or archive handles through the factory with existing cancellation/stale-generation behavior; verify archive job results match extracted folder results and cancellation tests pass.
- [x] 3.4 Keep single Open/New actions with a parented HIG boxed-list picker modal (`Folder…` / `ZIP Notebook…` rows, initial focus, Cancel/Esc, localized labels) before native pickers, and implement open existing `.zip` plus create new `.zip` (default config, initial-page behavior, concise rejection when target path already exists without touching it); verify dialog/store/component tests and renderer flow tests.
- [x] 3.5 Update CLI, second-instance, `open-file`, and recent-path lifecycle flows to accept valid `.zip` notebook paths while rejecting invalid archives without changing active state; verify lifecycle/path tests for folder, archive, and invalid inputs.
- [x] 3.6 Implement archive file watching with debounce/coalescing, own-commit suppression, silent reload/reconcile for clean external changes, strict conflict preservation without rebase for dirty editors on save, and non-fatal corrupt-archive handling; verify watcher and service integration tests for external replace, own save, clean reload, dirty strict conflict, and corrupt archive.
- [x] 3.7 Make the asset protocol read bytes through the workspace handle with archive containment/limits and implement temporary extraction with private permissions, blocked-extension/mode checks, workspace-close/quit cleanup, and a 24-hour TTL sweep for crash leftovers; verify protocol and opener tests for archive images, traversal/hidden/non-image rejection, temp cleanup/TTL, and blocked executables.
- [x] 3.8 Keep MCP root validation folder-only in this change and add a boundary regression test proving MCP rejects `.zip` roots while folder MCP/Trash flows continue to pass; verify MCP test suite.

## 4. Renderer localization and archive UX feedback

- [x] 4.1 Add localized strings for ZIP notebook dialog choices, archive open/create/error feedback, recent notebook display, and archive-specific conflict/corrupt notices in all shipped catalogs; verify i18n catalog checks and renderer component tests for archive errors/recent rows.
- [x] 4.2 Update renderer Trash and settings surfaces only where archive workspace identity changes displayed notebook names/paths, ensuring no folder-only assumptions remain in notebook open/recent flows; verify store/component tests cover folder and archive displays.

## 5. Integration verification, documentation, and refactor

- [x] 5.1 Add end-to-end archive coverage for HIG open/new picker flow, creating/opening without overwriting existing paths, editing/saving/reopening, strict root layout, external replacement, clean reconcile, strict dirty-save conflict, active/inactive Trash plugin deletion/undo, resource rendering/opening, and full-rewrite performance measurements with large assets; verify focused E2E/Vitest suites, `scripts/verify.sh`, and `openspec validate --all --strict` pass.
- [x] 5.2 Update affected documentation notebook pages under `docs/` for live `.zip` notebooks, strict root layout, HIG chooser/new no-overwrite behavior, Zip64/format limitations and strict rejection, full-rewrite commits, cooperative sidecar locking/strict conflict behavior, 24-hour temporary extraction cleanup, Trash plugin integration, and developer architecture boundaries, refreshing `updated` timestamps and relative links; verify docs validation tests and link checks pass.
- [x] 5.3 Refactor the ZIP codec, archive adapter, workspace factory, and host integration to remove duplication and simplify boundaries without altering specified behavior; verify `scripts/verify.sh` and `openspec validate --all --strict` pass.

## Workflow follow-up

- Archive the change after strict verification and review requirements are satisfied.
- Verify the archived result with `openspec validate --all --strict`.
