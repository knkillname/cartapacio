# Tasks

## 1. Index cache and job runner

- [x] 1.1 Implement `src/core/search/index-cache.ts` load/save/clear helpers and tests for round-trip, corrupt/unknown version, and clearing.
- [x] 1.2 Implement `src/electron/main/jobs/job-core.ts`, `inline-runner.ts`, `worker-runner.ts`, `worker-entry.ts`, and multi-entry build config with cancellation/batch/crash containment; add job core and worker crash/restart tests.

## 2. Documentation update

- [x] 2.1 Record job runner/index cache implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Simplify job transport/caching helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
