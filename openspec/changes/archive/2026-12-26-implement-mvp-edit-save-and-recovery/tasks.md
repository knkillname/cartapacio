# Tasks

## 1. Edit view, saving, conflicts, and recovery

- [x] 1.1 Implement CodeMirror editor adapter and EditView with inline title commit/Escape/blur/collision/placeholder, Done-only header mode, Ctrl+S/Ctrl+E save/flush; wire into App with Read/Edit toggle.
- [x] 1.2 Extend notebook store with explicit save, conflict/reload/overwrite/cancel, persistent Retry banner, flush-before-navigation/close handshake, recovery debounced capture/banner/list/restore/discard, and toolbar/header state; update service save result/model and force recreate; add tests.

## 2. Documentation update

- [x] 2.1 Record Edit/save/conflict/recovery implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify editor/store save state helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
