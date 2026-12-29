# Tasks

## 1. Core Trash configuration, plugin, and retention policy

- [ ] 1.1 Add the reserved `.cartapacio/trash/entries/<id>/` path constants/helpers and `[trash] retention` parsing for the tokens `1h`, `1d`, `3d`, `7d`, `14d`, `30d`, with absent = off and per-key diagnostics for invalid values; verify unit tests cover every allowed token, absent, invalid token, number, `0`, boolean, and unknown-key cases.
- [ ] 1.2 Add the format-preserving retention edit operations that add/update `[trash] retention` or remove the key when automatic emptying is turned off; verify span-preserving config tests keep comments, formatting, unknown keys, and unrelated sections intact on both paths.
- [ ] 1.3 Register the single notebook-scoped `trash` plugin descriptor enabled by default with localized label/description in all shipped catalogs, ensuring its static Notebook Settings row exists independently of activation and no separate `trash-retention` plugin remains; verify registry/settings/localization tests.
- [ ] 1.4 Implement the pure retention policy mapping duration tokens to thresholds and computing expired Trash entry ids from `(entries, token, now)` with absent/invalid handling, plus boundary tests for every token and invalid timestamps.
- [ ] 1.5 Expose retention token, plugin activation, and archive-ready Trash DTO/shared state changes without leaking hidden paths; verify core/model and presentation tests cover absent, valid, and invalid values.

## 2. Host notebook-local Trash, plugin-gated deletion, migration, scheduler, and MCP

- [ ] 2.1 Implement the `NotebookTrashStore` interface and folder reserved-area backend backed by `<root>/.cartapacio/trash/entries/<id>/` while keeping hidden paths outside `RelPath` and core `StorageAdapter`; verify persistence, listing, payload reads, remove, empty, and hidden-path isolation tests.
- [ ] 2.2 Gate page/resource deletion on resolved `trash` plugin activation: active plugin persists snapshot before removal and returns a persistent Trash id; inactive plugin writes no `.cartapacio/trash/` entry, removes files, and returns only the in-memory toast snapshot without a persistent id; preserve failure-abort behavior when active; verify service/handler tests for both modes and restore/undo paths.
- [ ] 2.3 Scope Trash IPC/dialog operations to the active notebook and require the active `trash` plugin: make `trash:list`, `trash:delete`, and `trash:empty` workspace-authorized alongside `trash:restore`, reject/omit operations when the plugin is inactive or no notebook is open, and retain app-data Trash only as a legacy reader; verify handler/service tests.
- [ ] 2.4 Implement idempotent legacy migration that runs only when a folder workspace opens with the `trash` plugin active, copies matching app-data entries into the notebook, verifies them, then removes legacy copies while preserving orphans and failure recovery data; verify success, inactive deferral, orphan preservation, write failure, and repeated-open tests.
- [ ] 2.5 Implement the retention scheduler on workspace open and at most once every 30 minutes while open, serialized with workspace mutations, honoring plugin activation and retention token, with silent success, non-fatal failure toast, lifecycle cleanup, and no writes when nothing is expired; verify injected-clock tests for Nyquist cadence, all token thresholds, absent/inactive skip, failure behavior, and workspace dispose.
- [ ] 2.6 Update MCP Trash tools to require the authorized workspace's active `trash` plugin, return structured plugin-inactive errors when disabled, scope reads/writes to that workspace's internal Trash, reject cross-workspace entry ids, and support configuration reads/updates for the new retention tokens; verify stdio MCP tests for active/inactive plugins, two workspaces, confirmation gating, and no app-data Trash writes.

## 3. Renderer menu, Trash dialog, toast undo, and retention settings

- [ ] 3.1 Show the primary-menu `Trash` item only while an active notebook has the `trash` plugin active, remove the no-notebook empty-dialog path, and scope the renderer Trash store/dialog to the active workspace; verify store/component tests for menu visibility, plugin toggle, per-notebook listing, restore/delete/empty, and accessibility/localization.
- [ ] 3.2 Update renderer toast deletion/Undo state to distinguish persistent Trash ids from memory-only snapshots, restoring memory snapshots only while the toast is visible and discarding them on toast dismissal/expiry; verify store/component tests for page and resource Undo in both plugin modes.
- [ ] 3.3 Render the static `trash` plugin row and, when active, the localized `Automatic Trash Emptying` switch plus `Empty Trash after` drop-down with only `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, and `30 days`; enabling with absent config selects and stores `30d`, switching off removes the key and disables the drop-down, and controls are hidden while the plugin is inactive; verify component/store tests, keyboard accessibility, and i18n catalog checks.
- [ ] 3.4 Update MCP catalog descriptions where Trash behavior is described so generated `openmcp.json` and runtime descriptions reflect the plugin-gated per-notebook Trash; verify catalog drift and OpenMCP validation tests.

## 4. Integration verification, documentation, and refactor

- [ ] 4.1 Run the focused Trash, config, plugin, scheduler, renderer, MCP, and i18n suites plus `scripts/verify.sh` and `openspec validate --all --strict`; verify all pass with no source-limit, scenario, or purity regressions.
- [ ] 4.2 Update affected documentation notebook pages under `docs/` for the notebook `trash` plugin, plugin-disabled deletion/Undo behavior, legacy migration, retention periods, and HIG controls, refreshing `updated` timestamps and relative links; verify docs notebook validation tests and link checks pass.
- [ ] 4.3 Refactor the changed Trash, configuration, plugin, scheduler, deletion/undo, and renderer code to simplify shared logic without altering specified behavior; verify `scripts/verify.sh` and `openspec validate --all --strict` pass.

## Workflow follow-up

- Archive the change after strict verification and review requirements are satisfied.
- Verify the archived result with `openspec validate --all --strict`.
