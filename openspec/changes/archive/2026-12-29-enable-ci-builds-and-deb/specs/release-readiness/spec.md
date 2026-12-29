# Spec Delta

## ADDED Requirements

### Requirement: Verification workflow runs all tests and platform builds on push
The reusable verification workflow triggered by push, pull request, manual dispatch, and release calls MUST execute the strict verification suite, Playwright Electron E2E, scenario coverage, and every platform test/build job (RPM and Fedora validation, macOS arm64/x64 packaging and smoke, Windows x64 packaging and smoke, and Ubuntu 26.04 Debian packaging) without opt-in repository-variable gates or conditional skips.

#### Scenario: Every push runs all verification jobs
- **WHEN** a commit is pushed or a pull request is opened on any branch
- **THEN** the verification workflow schedules the strict Linux verification job, Debian package job, RPM and Fedora jobs, macOS arm64/x64 jobs, and Windows x64 job with no `if` job-level gate disabling them

#### Scenario: Electron E2E always runs in verification
- **WHEN** the Linux verification job runs
- **THEN** it executes `xvfb-run -a npm run test:e2e` unconditionally before the full scenario coverage gate and fails the job on any test failure

#### Scenario: Platform build failures fail verification
- **WHEN** any platform package build, smoke validation, artifact validation, or E2E/coverage check exits non-zero
- **THEN** the pushed commit or pull request verification fails before artifacts can be treated as valid
