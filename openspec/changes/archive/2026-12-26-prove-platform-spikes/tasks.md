# Tasks

## 1. Spike records and proof checks

- [x] 1.1 Add `docs/development/platform-spikes.md` ADR page covering storage/atomic containment, watcher/index reconcile, utilityProcess vs worker_threads jobs and cancellation/serialization, Electron lifecycle/security/protocol/sandbox, Markdown/CodeMirror/TOML/YAML parity, and browser/Android capability limits; link it from `docs/development.md`.
- [x] 1.2 Add `tests/spikes.test.ts` proving the ADR coverage and scanning `src/core` for forbidden Node/Electron/Vue/DOM imports.

## 2. Documentation update

- [x] 2.1 Refresh `docs/development.md` link/timestamp and keep the docs notebook validation test green.

## 3. Refactor

- [x] 3.1 Simplify the ADR page and test helper without changing specified checks; verify with `scripts/verify.sh` and `openspec validate --all --strict`.
