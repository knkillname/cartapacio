# Tasks

## 1. Fix release Windows gettext discovery

- [x] 1.1 Update `.github/workflows/release.yml` Windows dependency installation to reuse Verify's `msgfmt.exe` fallback roots and add a contract assertion in `tests/electron/windows-release-workflows.test.ts`.

## 2. Verification and publication

- [x] 2.1 Run focused workflow tests, full `scripts/verify/verify.sh`, and release metadata validation; archive the change and commit/push to `main`.
- [x] 2.2 Move the annotated `v1.0.0` tag to the corrected release commit, force-push it, and monitor the Release workflow to successful publication.
