# Tasks

## 1. IPC, preload, and security

- [x] 1.1 Add shared IPC envelope/channel types and implement `IpcRouter` + `WorkspaceRegistry` with schema guards, authorization, cancellation, structured errors, and event emission; add tests.
- [x] 1.2 Implement `security.ts` lockdown helpers and external URL validation with tests; wire router/security into main and expand preload contextBridge API.

## 2. Documentation update

- [x] 2.1 Record IPC/preload/security implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Consolidate IPC envelope/error helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
