# Design

## Context

See `proposal.md` and the plan at `tmp/spec-code-alignment-plan.md`. The codebase is a single Electron 45 + Vue 3 + TypeScript application with an isomorphic core, and scenario coverage is 950/970 automated plus 4 manual-only scenarios. The remaining 16 automated gaps are a mix of missing implementation against already-correct specs, one intentional spec clarification (`note-management` page creation), and missing verification enforcement. The change is cross-cutting across renderer UI, Electron service startup/watcher handling, core error contracts, TypeDoc configuration, localization catalogs, tests, and documentation.

## Goals / Non-Goals

**Goals:**

- Implement all 16 gap behaviors without changing persistence formats or architecture boundaries.
- Keep UI behavior accessible, localized in all five shipped locales, and consistent with GNOME HIG/Adwaita-inspired patterns.
- Make every gap traceable to a genuine passing automated test (or existing manual-only host evidence where host-dependent), and update scenario coverage policy/baseline and documentation.
- Preserve strict verification gates: Prettier, ESLint, vue-tsc, source limits, Vitest, E2E, build, TypeDoc, OpenSpec strict validation, i18n catalogs, scenario coverage.

**Non-Goals:**

- Rewriting notebook/XDG formats or changing release/installer layouts.
- Adding third-party plugin execution, network/loopback services, or Rust/GTK dependencies.
- Turning the four host/visual manual-only scenarios into artificial automated assertions.
- Introducing new product behaviors beyond the documented specs and plan decisions.

## Decisions

### About dialog and UI text/vocabulary (G01, G08, G09)

- Add `AboutDialog.vue` using the existing `ModalDialog` accessibility/focus-trap/Esc pattern, rendering the bundled `src/renderer/src/assets/app-icon.svg`, application name, and version from the existing `app:get-info` IPC (`app:get-info` already returns `{ name, version, platform, appId }`). Use typed `bridge.request` (or a small preload helper) without adding unvalidated channels.
- Wire `App.vue` `onMenuAction('about')` to open the dialog and remove the placeholder “later milestone” toast.
- Audit all renderer/main user-facing strings: replace content `note`/`folder` terms with `page` terminology (except notebook-folder selects), remove trailing periods from single-sentence headings/descriptions/placeholders/toasts/dialogs (preserving multi-sentence messages), and update all `.pot`/`.po` catalogs. Add a lightweight contract test scanning messages for regressions.
- Alternative considered: only updating the About requirement/spec — rejected because the source already documents the dialog and UI conventions as required behavior.

### Access keys for menus and dialogs (G02)

- Use the existing `src/core/i18n/mnemonics.ts` allocator and `useSurfaceAccessKeys` helper; add a small rendering primitive (e.g., `MnemonicLabel.vue` or helper) that renders an underlined mnemonic character while exposing the stripped accessible name (`stripMnemonicMarkers`).
- Grant each open surface its own mnemonic set: primary/page/context menus, Preferences, Notebook Settings, Properties, page dialogs, confirmation/trash/recovery/conflict dialogs, and applicable productivity dialogs. Handle `Alt`+mnemonic for menu activation and dialog focus, preserving Tab/Return/Esc and focus traps.
- Keep translation labels as source strings; if explicit stable keys are required in a locale, use existing `explicitMnemonic` marker handling without leaking markers into accessible names. Add component tests for uniqueness, activation/focus, localized fallback, and no-usable-letter behavior.
- Alternative considered: hard-coding English access keys — rejected because labels are localized and the core allocator already supports Unicode/translation.

### Adaptive Read-view width (G03)

- In `ReadView.vue` (or a small composable), measure the rendered table wrapper's natural width against the comfortable reading measure (`--cp-read-measure` plus padding) after render, on content changes, and on window resize via `ResizeObserver`/`nextTick`. Apply a width class only when wide embedded content exceeds the default measure.
- CSS lets the Read-view column expand up to available content width with preserved margins; `.cp-table-wrap` keeps `overflow-x: auto` so narrow windows scroll the table horizontally without page overflow or mid-word breaks. Remove/recompute the adaptive class when leaving Read view and returning.
- Add Playwright layout assertions in `tests/e2e/scenario-ui.spec.ts` for wide-table expansion, ordinary-prose default width, narrow-width horizontal table scrolling, and reset/recalculate on Edit/Resources/Tasks transitions; keep existing ordinary-prose/wide/narrow measure tests passing.
- Alternative considered: pure `:has(.cp-table)` CSS without measurement — rejected because it cannot tell whether a table actually needs more than the default measure and would stretch ordinary pages with small tables.

### Localized domain failures (G04)

- Model path/file failures with structured codes/path-problem variants (extend `PathProblem`/`NotebookError` or add a renderer-facing error code union) instead of exposing raw English messages. Keep core pure: core returns codes/details, renderer localizes/presents.
- Add a renderer error-presentation helper (used by notebook/resource/settings/trash stores, dialogs, and App events) that maps:
  - hidden-path/resource failures to the complete localized resource-name message with no raw domain reason text;
  - underlying filesystem errors to a localized template containing the technical detail (`%1$s`) while preserving the existing page/dialog/editor failure state;
  - broken-link reasons to localized labels instead of raw English domain strings.
- Update POT/PO catalogs for every new template across all five shipped locales; keep source `.po` complete and verify with `scripts/i18n.sh check`.
- Alternative considered: translating raw English strings at the edge with a lookup — rejected because it leaves unstructured domain errors and is brittle across callers.

### Public TSDoc enforcement (G05)

- Enable `validation.notDocumented: true` in `typedoc.json` (already `treatWarningsAsErrors: true`), excluding test-only support via `tsconfig.typedoc.json`/entry scope. Run `npm run docs:check`, document every missing exported core declaration with concise TSDoc contracts (arguments, return, errors, invariants), and keep all files under 1,000 lines.
- Add a contract test (in the documentation scenario tests) asserting the strict setting is enabled and missing documentation fails a fixture/probe; update `docs/development/api-documentation.md` and parity notes.
- Alternative considered: amending the spec to defer enforcement — rejected because the requirement is explicit and the existing audit already tracks the gap.

### Page creation semantics and startup robustness (G06, G07, G10, G11)

- **G06:** Keep the existing UI semantics: `New Page` creates an untitled page as a sibling in the active page's parent/section folder (or root when no page/root page is active), while `New Subpage` from the context menu creates inside the selected page folder. Update `note-management` wording in the delta spec and add a focused component test covering both actions; no behavior change unless product explicitly reverses this decision.
- **G07:** Change `NotebookService.validateRoot/openCanonical` so failure to create the default `cartapacio.toml` does not reject opening a new notebook: catch the write error, ensure no partial config remains, record a notice, and still open/return the workspace snapshot. Renderer `applyOpenResult` maps a new `default-config-failed` notice to a localized toast.
- **G10:** Extend the startup result contract (`NotebookService.initialView` + IPC handler + `applyOpenResult`) with a notice path for a remembered notebook that is missing/unreadable, without forcing a snapshot: renderer shows the placeholder and a localized `last-notebook-unavailable` toast and does not write to the notebook folder. Keep `persistGuiState: false` headless MCP behavior unaffected.
- **G11:** Extend the watcher subscription contract with optional per-watch error/overflow callback (or service-level error listener) implemented by `NodeFileWatcher`; `NotebookService` coalesces error-triggered `handleWatch(ws)` full reconciles, ignores disposed workspaces, and applies only latest generations. Add fake-watcher overflow/error tests and preserve normal debounced batch behavior.
- Alternative considered for G10: emitting a toast event from the service before the renderer subscribes — rejected due startup ordering races; a typed startup notice is deterministic.

### Verification, coverage, and OpenSpec workflow

- Phase the implementation into reviewable task groups corresponding to the plan; update tests and `openspec/coverage.yaml` tuples/titles as each scenario is satisfied. Only after both full runner reports (`npm test`, `xvfb-run -a npm run test:e2e`) are generated, run `npm run update:scenario-baseline` and set `minimumPercent` to the floor of measured coverage (expected 99 for 966/970 = 99.59%); keep four manual-only scenarios separately reported.
- Refresh all touched `docs/` pages with `updated` timestamps and valid relative links; keep `docs/development/manual-ui-verification.md` sections current.
- Keep change artifacts and archived specs synchronized: validate strict, archive only after implementation and checks pass, commit after archive.

```mermaid
classDiagram
  class AboutAndText {
    +openAboutDialog()
    +localizedText()
    +pageVocabulary()
  }
  class AccessKeys {
    +allocateMnemonics()
    +activateMnemonic()
    +accessibleName()
  }
  class ReadLayout {
    +measureWideTable()
    +applyAdaptiveWidth()
    +resetOnLeave()
  }
  class ErrorPresentation {
    +mapPathProblem()
    +wrapFilesystemError()
    +preserveState()
  }
  class StartupAndWatcher {
    +openNewNotebook()
    +reportMissingLastNotebook()
    +recoverWatcherOverflow()
  }
  class StrictDocs {
    +enforcePublicTSDoc()
  }
  class ScenarioCoverage {
    +linkTests()
    +updateBaseline()
  }
  AboutAndText --> AccessKeys : shared accessible UI primitives
  ReadLayout --> ScenarioCoverage : Playwright scenarios
  ErrorPresentation --> ScenarioCoverage : localized tests
  StartupAndWatcher --> ErrorPresentation : notices/errors
  StrictDocs --> ScenarioCoverage : documentation tests
```

The design follows **SRP** by separating UI primitives, layout measurement, error presentation, startup/watcher recovery, and documentation verification; **DRY** by reusing the existing mnemonic allocator, IPC app-info, notice mechanism, watcher port, and single scenario manifest; and **KISS** by extending existing contracts minimally rather than adding parallel systems.

## Risks / Trade-offs

- [Access-key changes can break dialog focus/Esc behavior or pollute accessible names] → Use one shared mnemonic primitive, preserve ModalDialog focus traps, and test every surface plus accessible-name stripping.
- [Adaptive width measurement can cause resize jank or layout loops] → Measure after render with guarded ResizeObserver updates, CSS bounds, and Playwright layout assertions; reset outside Read.
- [Localized error migration can change existing error assertions/translations] → Introduce structured codes + presentation layer first, update catalogs comprehensively, and preserve failure state in tests.
- [Enabling TypeDoc `notDocumented` can reveal many missing exports] → Inventory `npm run docs:check`, add TSDoc without behavior changes, exclude test-only code, and verify in focused passes.
- [Startup notice contract changes can affect MCP headless mode] → Keep guided GUI behavior behind `persistGuiState`/renderer notice handling and test headless service behavior unchanged.
- [Watcher error callback could cause refresh storms] → Coalesce/guard error-triggered refreshes, ignore disposed workspaces, and test overflow followed by normal batches.
- [Coverage policy changes can hide regressions] → Only update baseline after full reports pass, raise minimum to measured floor, and keep manual evidence separate from automated percentage.

## Migration Plan

1. Implement UI/accessibility/text and adaptive layout changes with component/E2E tests; update catalogs and manual docs.
2. Implement localized error mapping, TSDoc enforcement, page-creation wording alignment, config/startup notices, and watcher recovery with focused tests.
3. Refresh scenario links/manual evidence, regenerate full reports, update baseline/minimum/docs parity counts, run all verification gates, archive the change, and commit.
4. No user data or persistence migration is required; rollback is a normal revert of the implementation/change commit sequence.
