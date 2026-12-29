# Spec Delta

## MODIFIED Requirements

### Requirement: Verification workflow runs all tests and platform builds on push
The reusable verification workflow on push, pull request, manual dispatch, and release calls MUST run the strict verification suite, unconditional Electron E2E, scenario coverage, and four named platform jobs—`Verify`, `Linux`, `Windows`, and `MacOS`—covering all tests and platform package builds without opt-in job gates or conditional skips.

#### Scenario: Every push runs all verification jobs
- **WHEN** a commit is pushed or a pull request is opened on any branch
- **THEN** the verification workflow schedules exactly the `Verify`, `Linux` (x86_64 and aarch64 matrix), `Windows`, and `MacOS` (arm64 and x64 matrix) jobs with no `if` job-level gate disabling them, and no separate `deb`, `rpm`, or `rpm-fedora` top-level jobs

#### Scenario: Electron E2E always runs in verification
- **WHEN** the Verify job runs
- **THEN** it executes `xvfb-run -a npm run test:e2e` unconditionally before the full scenario coverage gate and fails the job on any test failure

#### Scenario: Platform build failures fail verification
- **WHEN** any platform package build, smoke validation, artifact validation, or E2E/coverage check exits non-zero
- **THEN** the pushed commit or pull request verification fails before artifacts can be treated as valid
