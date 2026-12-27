# Proposal

## Why

The editing and notebook specifications need to reflect the TypeScript/Electron architecture: CodeMirror with Web Worker parsing, watcher-driven reconcile, baseline content-hash conflict detection, a disposable app-cache index outside notebooks, requestId-correlated cancellable jobs, scheme allowlists for external links, executable-safe asset opening, and canonical containment for the custom resource protocol.

## What Changes

- Adapt `notebook-workspace` and `notebook-configuration` to platform-selected storage roots (Linux XDG preserved) and Electron/Vue implementation terminology.
- Extend `notebook-performance` with a persistent disposable incremental index in the app cache outside notebooks, utilityProcess/worker_threads/Web Worker jobs, watcher reconcile, and requestId/generation cancellation.
- Adapt `notebook-search` to the HIG Vue search bar and index-backed correlated streaming jobs.
- Adapt `note-editor` to CodeMirror decorations, Web Worker/lazy rendering, baseline hash/stat conflict detection, and non-disruptive watcher notifications.
- Tighten `markdown-links` and `page-resources` with external scheme allowlists, canonical asset containment, executable/launcher denial, and hardened custom asset protocol rules.

## Capabilities

### Modified Capabilities

- `notebook-workspace`
- `notebook-configuration`
- `notebook-performance`
- `notebook-search`
- `note-editor`
- `markdown-links`
- `page-resources`

## Impact

Affects persistence internals, concurrency/indexing, security boundaries, and editor/render architecture. User-visible note formats, explicit-save rules, and navigation behavior remain unchanged.
