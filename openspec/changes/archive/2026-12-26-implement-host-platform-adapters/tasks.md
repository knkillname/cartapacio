# Tasks

## 1. Platform adapters

- [x] 1.1 Implement appearance, dialogs, opener, hardened asset protocol resolver, and platform capability modules under `src/electron/main/adapters`; add tests with fake nativeTheme/dialog/shell and temp files including symlink/executable/traversal cases.
- [x] 1.2 Wire appearance events, opener IPCs, privileged asset protocol registration/handler, and platform capability reporting into Electron main; verify build.

## 2. Documentation update

- [x] 2.1 Record host platform adapter implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Consolidate containment/executable-denial helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
