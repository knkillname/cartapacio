# Tasks

## 1. Fix workflow pipelines and tests

- [x] 1.1 Replace early-closing `grep -q` pipelines in verify and release workflows with full-stream `grep -F`/`-Fx`/`-E` redirections to `/dev/null`; remove the `pipefail` workaround in the release validation test.
- [x] 1.2 Validate workflow YAML, run focused packaging/workflow tests, and re-run the local Linux artifact validation script under `set -euo pipefail`.

## 2. Documentation and verification

- [x] 2.1 Update the `CHANGELOG.md` Unreleased Fixed note; confirm no documentation notebook page update is required.
- [x] 2.2 Run full `scripts/verify/verify.sh`, archive the change, commit/push, and monitor GitHub Actions until all jobs pass.
