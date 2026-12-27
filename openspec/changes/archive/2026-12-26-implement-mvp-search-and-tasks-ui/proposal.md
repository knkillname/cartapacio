# Proposal

## Why

The MVP needs live incremental search across the active notebook with safe cancellation and view restoration, plus a pending-tasks explorer with checkbox completion, source-note navigation, ignored-folder exclusion, and watcher-driven refresh.

## What Changes

- Add renderer search store with debounced queries, generation/requestId correlation, cancellation of superseded/closed searches, incremental batch merging sorted by core ranking, activation that opens existing/pending pages through normal navigation, view restoration, and snapshot-generation refresh; wire IPC search events in App.
- Add renderer tasks store with collection, completion that removes tasks only on success and toasts failures, source-note activation, plugin gating, and snapshot-generation refresh.
- Add HIG SearchBar, SearchView placeholders (guide/searching/No Results) with accessible streaming result list and keyboard arrows/Return, TasksView list with cross/check accessible checkboxes, and header Search Pages/Tasks toggles with `Ctrl+F`/Edit policy and plugin-active gating.
- Add store/component tests covering streaming/stale/cancel/activation, tasks completion/failure/refresh, and accessible controls; no spec-level behavior changes.

## Non-goals

- Post-MVP advanced search filters, index browsing, or task editing beyond completion.
