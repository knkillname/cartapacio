# Tasks

## 1. Lifecycle and window

- [x] 1.1 Implement `src/electron/main/lifecycle.ts` path argument validation, open-path queue, close coordinator, and window-state tracker; add unit tests for invalid paths, forwarding, close allow/block, and debounced state persistence.
- [x] 1.2 Wire the Electron main entrypoint for single-instance lock, BrowserWindow creation, window state hooks, second-instance path forwarding, close/before-quit handshake, and preload path; verify build.

## 2. Documentation update

- [x] 2.1 Record lifecycle/window implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify lifecycle state handling and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
