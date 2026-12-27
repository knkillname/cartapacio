# Tasks

## 1. Search and tasks UI and stores

- [x] 1.1 Add search/tasks/shared DTOs, search and tasks Pinia stores with generation/requestId cancellation, incremental merging, activation, completion, and snapshot refresh; extend notebook store content view state and app event routing.
- [x] 1.2 Implement SearchBar, SearchView placeholders/results with keyboard navigation, TasksView list/checkboxes, header Search Pages/Tasks toggles and `Ctrl+F` policy; add component/store tests for streaming, stale/cancel, completion/failure, and accessibility.

## 2. Documentation update

- [x] 2.1 Record search/tasks UI implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify search/tasks state helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
