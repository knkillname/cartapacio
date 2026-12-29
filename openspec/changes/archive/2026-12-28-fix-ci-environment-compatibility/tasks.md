# Tasks

## 1. CI-compatible test and workflow fixes

- [x] 1.1 Update the Electron dependency test to resolve the final output line from the `require('electron')` probe and add explicit Electron runtime bootstrap steps after `npm ci` in `.github/workflows/verify.yml` and `.github/workflows/release.yml`.
- [x] 1.2 Update the `dpkg-shlibdeps` packaging integration test to use `process.execPath` as a dynamic ELF fixture and append `--ignore-missing-info` to the `dpkg-shlibdeps` invocation in `scripts/build-deb.sh` while preserving dependency merging and contract assertions.
- [x] 1.3 Update documentation/change records if any workflow or test wording changed; confirm no docs notebook or spec-level behavior update is required, then verify focused tests, YAML/workflow tests, `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, archive the change, and commit the fix. Confirmed: no docs notebook or spec-level behavior update is required.
