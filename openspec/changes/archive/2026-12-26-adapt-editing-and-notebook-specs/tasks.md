# Tasks

## 1. Specification updates

- [x] 1.1 Update `notebook-workspace` and `notebook-configuration` delta requirements for platform-selected storage roots and Electron/Vue host terminology.
- [x] 1.2 Update `notebook-performance` with utilityProcess/worker_threads/Web Worker job model, requestId/cancellation, watcher reconcile, and a persistent disposable app-cache index outside notebooks.
- [x] 1.3 Update `notebook-search` and `note-editor` delta requirements for HIG Vue search, CodeMirror/Web Worker/lazy rendering, baseline hash/stat conflict detection, and watcher behavior.
- [x] 1.4 Update `markdown-links` and `page-resources` delta requirements for external scheme allowlists, executable-safe asset opening, canonical containment, and hardened custom asset protocol rules.

## 2. Documentation update

- [x] 2.1 Record that detailed user-facing documentation notebook updates for these architecture changes are covered by change `update-documentation-notebook` (OS-43); no behavioral documentation change is required by this specification adaptation.

## 3. Refactor

- [x] 3.1 Review adapted requirements for duplication/contradiction and verify with `openspec validate --all --strict`.
