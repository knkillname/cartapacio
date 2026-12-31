# Tasks

## 1. Opener and IPC support

- [x] 1.1 Extend `src/core/ports/system.ts` and `src/electron/main/adapters/opener.ts` with `openNotebookResourcesDirectory(workspaceId, basePath)` supporting validated folder bundle directories and defensively rejecting archive workspaces; remove extension/executable blocklist checks from asset and archive opening while keeping containment, symlink, regular-file, and archive-entry validation.
- [x] 1.2 Register the authorized IPC channel `opener:open-resources-directory` in `src/electron/main/index.ts` and verify host/archive/folder tests cover assets of any type, folder directory opening, archive directory rejection without extraction, unsafe paths, and handler failure.
- [x] 1.3 Update opener adapter tests (`platform-adapters.test.ts`, `archive-adapters.test.ts`, and related host tests) for all-file OS opening and resources-directory behavior; verify targeted Vitest suites pass.

## 2. Renderer Resource Explorer behavior

- [x] 2.1 Update `src/renderer/src/stores/resources.ts` with selection state, double-click/keyboard activation calling `openResource`, `openResourcesFolder` IPC call with failure toast, and the `.zip` disabled guard; verify store/component tests pass.
- [x] 2.2 Update `src/renderer/src/components/ResourcesView.vue` so single click selects/focuses with visible non-color selection state, double-click and Enter/Space open, Rename/Delete stop propagation, and a localized secondary `Open Resources Directory` toolbar action uses the existing Adwaita-style folder icon/tooltip/accessible name in logical Tab order and is disabled with an accessible explanation in `.zip` notebooks; verify component accessibility, HIG writing-convention, keyboard, high-contrast, large-text, ZIP-disabled, and interaction tests.
- [x] 2.3 Add the new user-facing strings to `po/cartapacio.pot` and all shipped `.po` catalogs (`es`, `fr`, `de`, `pt_BR`, `it`) and verify `scripts/i18n/i18n.sh check`; verify localized component/installer-i18n tests remain green.

## 3. Documentation, verification, and refactor

- [x] 3.1 Update `docs/user-guide/resources.md`, `docs/development/manual-ui-verification.md`, and `CHANGELOG.md` to describe opening the current resources directory in folder notebooks, the disabled ZIP mode explanation, double-click/keyboard OS-default opening of every regular file, archive asset temp cleanup, the removal of extension/executable blocklists, and the HIG accessibility/writing-convention checks (toolbar hierarchy/tooltip, disabled state, selection/focus cues, keyboard-only operation, localized non-modal toasts, high contrast, large text, narrow width); verify `tests/docs.test.ts` and link/front-matter checks.
- [x] 3.2 Run `scripts/verify/verify.sh`, `openspec validate --all --strict`, and the scenario coverage link check; resolve any failures and confirm `openmcp.json` remains unchanged.
- [x] 3.3 Refactor the new opener/store/UI logic and tests to remove duplication and simplify folder directory resolution, ZIP disabled-state handling, and error handling without changing specified behavior; re-run `scripts/verify/verify.sh`.

## Workflow follow-up

- Run the OpenSpec verify-change workflow and resolve every CRITICAL, WARNING, and SUGGESTION finding before archiving.
- Archive the change, commit with the repository author identity, and push.
