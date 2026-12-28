# Proposal

## Why

Scenario coverage is 950/970 (97.94%), but the remaining 16 automated gaps expose real implementation and specification drift: an unimplemented About dialog and UI text/access-key rules, missing adaptive Read-view width, raw domain error strings, deferred TypeDoc documentation enforcement, a page-creation wording mismatch, non-fatal config/startup error handling, and watcher overflow recovery. This umbrella change aligns the implementation with the existing behavior contracts and records the one intentional spec clarification (page creation semantics) so the project can reach full automated/manual traceability without weakening requirements.

## What Changes

- Implement the About dialog using the existing `app:get-info` data and bundled icon, and align page-first vocabulary and HIG single-sentence text conventions across the renderer and shipped catalogs.
- Wire GNOME-style access keys for menus and dialogs using the existing mnemonic allocator, with visible underlines, Alt+mnemonic activation/focus, unique keys per surface, and mnemonic-free accessible names.
- Implement adaptive Read-view page width for wide pipe tables: expand within the window when needed, keep comfortable prose measure, fall back to horizontal table scrolling when narrow, and reset/recalculate when leaving or returning to Read view.
- Replace raw domain/filesystem error strings in UI flows with structured path-problem codes and complete localized messages/templates, preserving existing failure state and technical detail.
- Enforce public core TSDoc via TypeDoc `notDocumented` warnings-as-errors and document any missing exports; exclude test-only support code.
- Align `note-management` `New Page` wording with the existing source/test behavior: `New Page` creates in the current section/parent folder, while `New Subpage` creates inside the selected page folder.
- Make new-notebook config-template write failures non-fatal with a toast and successful notebook open; show a brief localized toast when the remembered last notebook is missing/unreadable at startup without touching notebook files.
- Wire watcher error/overflow notifications to a coalesced full reconcile and latest-generation update.
- Add/refresh automated tests, manual evidence timestamps, scenario manifest/coverage baseline, and docs parity counts; target 966/970 automated (99.59%+) plus 4 manual-only scenarios.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: clarify that the About dialog presents the bundled application name, version, and icon without depending on a system icon theme.
- `code-documentation`: make missing public core documentation fail strict verification explicitly, with test-only support excluded.
- `internationalization`: clarify structured path-problem and localized template presentation for hidden-path and filesystem failures.
- `note-editor`: clarify adaptive Read-view width recalculation/reset behavior for wide tables.
- `note-management`: align `New Page` section/parent-folder creation semantics and distinguish it from `New Subpage`.
- `notebook-configuration`: clarify non-fatal default-config creation failure with no partial file, toast, and continued notebook open.
- `notebook-interface`: clarify About/access-key/HIG text/page-vocabulary/missing-last-notebook-toast behavior.
- `notebook-performance`: clarify coalesced full reconcile and latest-generation application when watcher events overflow or fail.

## Impact

- Renderer: `App.vue`, new About dialog, menus/dialogs access-key markup and key handling, `ReadView.vue`/styles, user-facing strings, renderer error mapping, and store error handling.
- Host/core: `NotebookService` startup/config/watcher handling, watcher error callback contract, structured domain/path error mapping, `typedoc.json`/`tsconfig.typedoc.json`, and TSDoc comments on exported core items.
- Localization/docs: all `.pot`/`.po` catalogs, `docs/development/*` (API documentation, scenario coverage, spec parity, verification, manual UI verification), and relevant user-guide pages.
- Tests/manifest: Vitest component/unit/electron suites, Playwright visual/layout E2E, `openspec/coverage.yaml` tuples/baseline/minimum, and archived spec parity counts.
- No changes to notebook/XDG persistence formats, the no-network/no-Rust/no-loopback architecture, or third-party plugin constraints.
