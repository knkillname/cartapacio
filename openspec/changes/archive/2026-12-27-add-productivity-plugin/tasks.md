# Tasks

## 1. Plugin registration and configuration

- [x] 1.1 Add the default-disabled, notebook-scoped `productivity` descriptor to `SHELL_PLUGINS` with localized source metadata and verify registry/default-preference/scoping tests pass, including existing plugin validation tests.
- [x] 1.2 Add pure core layout types and locale suggestion tables for `en`, `es`, `fr`, `de`, `pt_BR`, `it`, plus English fallback and base-language matching; verify unit tests cover every shipped locale, Unicode normalization, containment, ignored-folder rejection, and missing/invalid key diagnostics.
- [x] 1.3 Extend `cartapacio.toml` parsing with the `[productivity]` table and per-key diagnostics while preserving unknown keys and unrelated settings; verify config parser tests for valid, missing, invalid, and ignored-path values.
- [x] 1.4 Extend format-preserving config editing with a productivity-layout edit (single atomic edit for all five paths) and add the commented example to the default template; verify tests preserve comments/unknown keys and leave the file unchanged on validation failure.
- [x] 1.5 Add tests/assertions that plugin ids, default paths, frontmatter keys, and labels use generic productivity terminology and do not expose trademarked workflow names; verify `npm test -- tests/unit-core/config.test.ts` and relevant feature tests pass.

## 2. Core productivity model and use cases

- [x] 2.1 Implement pure project/frontmatter parsing, top-level list-block scanning with fenced-code/nesting exclusion, token parsing/formatting, diagnostics, and targeted span edits in `src/core/productivity/metadata.ts`; verify unit tests cover project statuses, contexts/time/energy/waiting/scheduled tokens, malformed metadata, unknown-token preservation, and byte-preserving edits outside target spans.
- [x] 2.2 Implement the baseline-checked capture operation, multiline single-item formatting, on-demand marker-valid note/folder creation, and exact-block Undo in core; verify unit tests cover first capture, append preservation, non-note refusal, conflicts, Undo success, and Undo refusal after intervening edits.
- [x] 2.3 Implement destination-first clarification operations for discard, reference, someday, next action, scheduled, waiting, project creation, and do-now semantics; verify unit tests cover every decision, destination failure leaving source unchanged, stale-source conflict, duplicate-on-interruption behavior, and missing project folder creation.
- [x] 2.4 Implement project status changes, action completion, stalled-project detection, and task completion semantics; verify unit tests cover done warnings without task mutation, completion marker preservation/timestamp refresh, waiting completion, and nested/ignored/inactive exclusions.
- [x] 2.5 Implement pure projections for overview, next actions, projects, waiting, scheduled, someday, Today, context/time/energy filtering, and review signals; verify unit tests cover unannotated/unestimated groups, local-day due/overdue calculations, external-change refresh inputs, and large-notebook performance bounds.
- [x] 2.6 Implement versioned app-local review progress and last-review state codec, separate from notebook files and MCP writes; verify unit tests cover resume state, completion timestamp, malformed/missing fallback, and byte-identical notebook files after review completion.

## 3. Electron host and IPC

- [x] 3.1 Add host productivity orchestration that composes core workflow/projections with existing Node storage baselines, scanning, note creation/save rules, and config updates; verify electron-unit tests cover capture append/create, clarification transitions, completion, project creation, and local review-state persistence.
- [x] 3.2 Add narrow typed IPC channels and preload contract entries for layout read/save, capture append, workflow queries/mutations, clarification transitions, project/action operations, and review state; verify router validation rejects malformed payloads/paths/baselines before touching files in electron/contract tests.
- [x] 3.3 Add renderer-side capture coordination so an open inbox always uses the active document session (clean or dirty) and a closed inbox uses the host baseline-checked append; verify component/store tests cover clean buffer, dirty buffer, closed note, external conflict, setup-first capture, and retry with retained input.

## 4. Renderer plugin surfaces

- [x] 4.1 Wire the `productivity` menu/header entries, unused in-app accelerator, content view, and settings surface behind resolved plugin activation; verify component tests cover enabled/disabled override, immediate enable/disable, leaving an open view to its prior content, and no note modification on disable.
- [x] 4.2 Build the accessible localized layout setup/editor dialog with path fields/choosers, locale-prefilled suggestions, reset-without-moving, validation messages, save failure rollback, focus management, and keyboard operation; verify component tests cover all locale suggestions, language switch preserving configured paths, invalid/ignored paths, and save behavior.
- [x] 4.3 Build the accessible quick-capture overlay with single focus, multiline capture, confirmation/Undo, retry errors, and setup integration; verify component tests cover keyboard/pointer operation, accessible names, focus restoration, and exact-item Undo behavior.
- [x] 4.4 Build the inbox clarification surface with one-item-at-a-time editing, all decision forms (discard/reference/someday/action/scheduled/waiting/project/do-now), optional context/time/energy controls, conflicts, and focus advance; verify component tests cover each decision, failure retention, undo, keyboard flow, and non-color-only status.
- [x] 4.5 Build the productivity navigation and views for next actions with filters, projects/stalled state, waiting, scheduled, someday, Today, empty/error states, and refresh from notebook changes; verify component tests cover cleaned action captions, unannotated groups, due/overdue states, stalled/project status transitions, ignored folders, and language-switch label updates without path changes.
- [x] 4.6 Build the resumable review surface with required signals, explicit actions, finish summary, local-only completion timestamp, and no scores/streaks; verify component tests cover section navigation, close/reopen resume, explicit mutations, finish with unchanged notes, keyboard operation, and high-contrast/non-color cues.

## 5. MCP integration

- [x] 5.1 Add `get_productivity_overview`, `capture_productivity_item`, and `review_productivity` descriptors/schemas to the shared MCP catalog; verify catalog/schema tests and deterministic OpenMCP generation pass after regenerating `openmcp.json`.
- [x] 5.2 Implement MCP runtime handlers using shared core workflow/projections and read-only app preference activation resolution; verify stdio/CLI tests cover active configured notebook, capture atomic append, disabled/unconfigured/invalid/ignored paths, unknown workspace, structured errors, and no GUI preference writes.
- [x] 5.3 Implement the localized `review_productivity` prompt using overview/page resources and proposal-only instructions; verify prompt tests cover required arguments, requested language, invalid workspace/arguments, no file mutation, and OpenMCP/catalog drift validation.

## 6. Localization and accessibility completeness

- [x] 6.1 Extract all productivity UI strings into `po/cartapacio.pot` and `POTFILES`, and add complete non-fuzzy translations with correct plural forms to `es`, `fr`, `de`, `pt_BR`, and `it`; verify `npm run i18n:check` passes and catalog checks report no missing/fuzzy productivity entries.
- [x] 6.2 Update the translation glossary and locale verification/manual verification coverage for productivity terms and all shipped locales; verify docs tests and the documented locale checklist include plugin identity, views, errors, accessible names, dates, and layout setup behavior in every locale.
- [x] 6.3 Add/adjust automated accessibility and localization coverage for the new plugin surfaces, including keyboard-only workflows, focus order/restoration, accessible names, non-color-only statuses, localized error/empty states, and date/duration formatting; verify the targeted component tests and accessibility checks pass.

## 7. Integration, documentation, and refactoring

- [x] 7.1 Add an end-to-end/component integration test that enables Productivity, completes setup, captures, clarifies representative items, checks views/Today/review, disables the plugin, and verifies portability/re-enable behavior with unchanged files where specified; verify the integration test passes.
- [x] 7.2 Run `bash scripts/verify.sh`, the MCP/OpenMCP validation tests, and documented manual UI checks for all shipped locales; fix any failures and verify the complete gate passes.
- [x] 7.3 Update the relevant documentation notebook pages (user guide for Productivity, plugin/preferences docs, shell-plugin developer guide, MCP docs, spec parity/verification docs, and any affected examples), refresh `updated` timestamps and relative links, and verify `npm test -- tests/docs.test.ts` plus `bash scripts/verify.sh` pass.
- [x] 7.4 Refactor the code changed by this change to remove duplication, simplify interfaces while preserving behavior, keep every source file at or below 1,000 lines with module overviews/TSDoc, and verify `bash scripts/verify.sh` passes.

## Workflow follow-up

- Archive the change after implementation, strict verification, and repository review requirements are satisfied.
- Validate the archived specs and publish the implementation according to the repository workflow.
