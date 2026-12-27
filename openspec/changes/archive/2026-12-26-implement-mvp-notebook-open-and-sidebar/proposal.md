# Proposal

## Why

MVP users need to open/create/restore notebooks, pick recent notebooks, see the nested page sidebar with pending pages, and land on the restored last page or initial/namesake page. This requires the host notebook service behind IPC plus the Vue notebook store and sidebar/placeholder surfaces.

## What Changes

- Implement host NotebookService: app preferences/state persistence, workspace open/new validation, config loading/diagnostics, reconciling scan + index cache, last-page restoration, configured/namesake initial-page planning/creation, recent list, watcher registration, and basic page read/save/mutation/config/journal/search/tasks/trash/recovery IPC handlers.
- Wire service, notebook IPC handlers, native open/new folder dialogs, and watcher into Electron main.
- Implement Pinia notebook store (snapshot, workspace, opened target, sidebar expansion, active page, open/new/refresh/recent actions) and Vue components: App integration, NoNotebook/EmptyNotebook placeholders, MainMenu + recent picker, recursive SidebarTree with accessible disclosure/selection/context-menu basics.
- Add host service integration tests and component/store tests.

No spec-level behavior changes (implements adapted specs).
