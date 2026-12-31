# Tasks

## 1. Fix renderer IPC serialization

- [x] 1.1 Add a Vue-proxy-unwrapping `plainIpcPayload()` helper in `src/renderer/src/stores/host.ts` and use it in `useNotebookStore.call()` before invoking the preload bridge, covering page saves, title commits, recovery snapshots, productivity calls, and other store IPC payloads.
- [x] 1.2 Update bridge mocks in `tests/component/editor-save.test.ts` and `tests/component/scenario-editor-note-flow.test.ts` to call `structuredClone(payload)` like Electron, verifying loaded-page Ctrl+S, Done, and close flush succeed; add an explicit baseline payload regression assertion if needed.

## 2. Fix semantic button hover surfaces

- [x] 2.1 Add suggested and destructive hover rules in `src/renderer/src/styles.css` so accent/danger buttons keep their semantic background instead of turning grey on hover, and add a CSS contract test in `tests/component/editor-styling.test.ts`.

## 3. Verification, documentation, and refactor

- [x] 3.1 Update `CHANGELOG.md` with a user-facing Fixed entry and `docs/development/manual-ui-verification.md` with the packaged-Electron Ctrl+S/Done/close and hover check; refresh the documentation `updated` timestamp and verify `tests/docs.test.ts`.
- [x] 3.2 Run `scripts/verify/verify.sh`, `openspec validate --all --strict`, and the scenario coverage link check; resolve failures and update spec-parity/coverage metadata for the modified note-editor requirements.
- [x] 3.3 Refactor the payload conversion and hover CSS changes to keep them small and DRY without changing specified behavior, then rerun the strict checks.
