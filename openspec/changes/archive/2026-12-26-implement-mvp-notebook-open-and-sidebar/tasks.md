# Tasks

## 1. Host service and MVP open/sidebar UI

- [x] 1.1 Implement NotebookService and IPC handlers with open/new/restore/last-page/initial/recent/config/page read-save/config/journal/search/tasks/trash/recovery operations; wire service, native dialogs, and watcher into main; add service tests.
- [x] 1.2 Implement notebook Pinia store, App integration, placeholders, main menu/recent picker, recursive accessible sidebar tree with pending pages/disclosure/selection/context-menu basics; add component/store tests.

## 2. Documentation update

- [x] 2.1 Record host service and MVP notebook/sidebar implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify service/store/sidebar helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
