# Tasks

## 1. About dialog, HIG text, and page vocabulary

- [x] 1.1 Add `AboutDialog.vue` using `ModalDialog`, the bundled `app-icon.svg`, and existing `app:get-info` IPC data (name/version); wire `About Cartapacio` in `App.vue`/`MainMenu.vue` and remove the placeholder toast. Add component tests for opening, name/version/icon, focus trap, Esc/close, and E2E coverage. Verify `npx vitest run tests/component/scenario-nav-shell.test.ts tests/component/scenario-nav-search-tasks-meta.test.ts` and `xvfb-run -a npx playwright test tests/e2e/scenario-ui.spec.ts`.
- [x] 1.2 Audit user-facing renderer/main strings for page vocabulary (`note`/`folder` content wording) and HIG single-sentence trailing periods; update strings and all `.pot`/`.po` catalogs while preserving multi-sentence messages and notebook-folder select wording. Add a contract test for the vocabulary/punctuation rules and verify `bash scripts/i18n.sh check`, i18n tests, and `tests/docs.test.ts`.
- [x] 1.3 Link the About, page-vocabulary, and single-sentence scenarios in `openspec/coverage.yaml` to the new tests and refresh `docs/development/manual-ui-verification.md` if the About check is listed; verify `npm run check:scenarios:links`.

## 2. Access keys for menus and dialogs

- [x] 2.1 Add a reusable mnemonic-label/access-key component or composable built on `src/core/i18n/mnemonics.ts` and `useSurfaceAccessKeys`, rendering visible underline markers while keeping accessible names mnemonic-free and supporting no-usable-letter fallback. Add unit/component tests for allocation, marker stripping, Unicode labels, and fallback.
- [x] 2.2 Wire primary/page/context menus and Preferences, Notebook Settings, Properties, page action, confirmation, Trash, Recovery, Conflict, Recent, and applicable Productivity dialogs to unique per-surface mnemonics with `Alt`+mnemonic activation/focus. Preserve Tab/Return/Esc/focus trap behavior and add tests for menu activation, dialog focus, uniqueness, and accessible names; verify focused component suites.
- [x] 2.3 Link both access-key scenarios in `openspec/coverage.yaml` and update manual/UI documentation if access-key checks change; verify `npm run check:scenarios:links` and `tests/docs.test.ts`.

## 3. Adaptive Read-view page width

- [x] 3.1 Implement adaptive Read-view width measurement in `ReadView.vue`/a composable using rendered table natural width and resize/content observation, with CSS expansion within available content width, preserved default prose measure, narrow-window table horizontal scrolling without page overflow, and reset/recalculation when leaving/returning from Edit, Resources, or Tasks. Add a component/unit test for class toggling and cleanup.
- [x] 3.2 Extend `tests/e2e/scenario-ui.spec.ts` with real-layout assertions for wide-table expansion, ordinary-prose default width, narrow table scrolling, and Edit/Resources/Tasks reset/recalculation. Link all remaining adaptive-width scenarios in `openspec/coverage.yaml` and verify `xvfb-run -a npx playwright test tests/e2e/scenario-ui.spec.ts` plus full E2E.

## 4. Localized domain failures and public TSDoc enforcement

- [x] 4.1 Replace raw domain/file error strings in core/UI flows with structured path-problem/error codes and a renderer presentation helper mapping hidden-path resource failures to complete localized messages and filesystem failures to localized templates with technical detail while preserving existing failure state. Update POT/PO catalogs for all five locales, add unit/component tests for hidden-path and filesystem-failure scenarios (including no raw English domain reasons), and verify `bash scripts/i18n.sh check` plus targeted suites.
- [x] 4.2 Enable `validation.notDocumented: true` in `typedoc.json` with test-only support excluded, add TSDoc to every missing exported core declaration, and add a contract test proving missing public documentation fails strict TypeDoc checks. Verify `npm run docs:check` and documentation tests.
- [x] 4.3 Link both typed-domain-failure and documentation-coverage scenarios in `openspec/coverage.yaml`; update `docs/development/api-documentation.md` notes and verify `npm run check:scenarios:links` and `tests/docs.test.ts`.

## 5. Page creation alignment and startup/watcher robustness

- [x] 5.1 Align `note-management` page-creation wording with the implemented `New Page` (current section/parent folder) vs `New Subpage` (selected page folder) behavior via the delta spec; add/adjust focused component tests covering both actions and root creation, then verify `openspec validate align-specs-with-code --strict` and targeted page-management tests.
- [x] 5.2 Make new-notebook `cartapacio.toml` write failure non-fatal in `NotebookService`: catch creation error, leave no partial config, return a startup notice, and keep opening the notebook; renderer maps the notice to a localized toast. Add service/component tests for failure and existing-config preservation, update catalogs if needed, and link `Default configuration failure is non-fatal`.
- [x] 5.3 Surface a typed localized startup notice when the remembered last notebook is missing/unreadable in `initialView`, showing the placeholder and brief toast without writing to the notebook folder; keep headless MCP behavior unchanged. Add service/renderer tests and link `Last notebook unavailable`.
- [x] 5.4 Wire watcher error/overflow callbacks through the watcher port/`NodeFileWatcher` into coalesced full reconcile handling in `NotebookService`, guarded against disposed workspaces and applying latest generations. Add fake-watcher/Node watcher overflow-recovery tests, verify normal debounced batches still pass, and link `Watcher overflow recovers`.

## 6. Coverage, documentation, and verification

- [x] 6.1 Add/refresh all remaining scenario tests and manifest links, regenerate full Vitest and Playwright reports (`npm test`, `xvfb-run -a npm run test:e2e`), and run `npm run check:scenarios -- --json`; update `minimumPercent` to the floor of measured coverage (expected 99 for 966/970) and baseline via `npm run update:scenario-baseline`, then verify the full gate passes with four manual-only scenarios reported separately.
- [x] 6.2 Update the relevant `docs/` notebook pages: `docs/development/api-documentation.md`, `docs/development/scenario-coverage.md`, `docs/development/spec-parity.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, `docs/development/manual-ui-verification.md`, and any affected user-guide pages; refresh `updated` timestamps and validate relative links. Verify `npx vitest run tests/docs.test.ts tests/spec-parity.test.ts` and `scripts/i18n.sh check`.
- [x] 6.3 Refactor the changed renderer/host/core code to remove duplication, unused helpers, and obsolete placeholders while keeping files at or below 1,000 lines with module overviews/TSDoc; verify `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`.

## Workflow follow-up

- Archive `align-specs-with-code` after strict verification and review, merging the eight capability deltas into the main specs.
- Re-run `openspec validate --all --strict`, `npm run check:scenarios`, and the full verification gate after archiving; commit the change.
