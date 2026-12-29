# Tasks

## 1. CI timeout hardening

- [x] 1.1 Add an explicit 120-second timeout to the `verifies dynamic library dependencies from the packaged Electron binary through dpkg-shlibdeps` scenario in `tests/docs-scenarios-app-shell.test.ts` without changing its assertions.
- [x] 1.2 Confirm no documentation notebook or spec-level behavior update is required for this test-only CI stability change, run focused test plus `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit/push.
