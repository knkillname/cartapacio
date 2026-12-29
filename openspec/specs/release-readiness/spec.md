# release-readiness Specification

## Purpose
Defines continuous integration, mandatory release gating, release metadata consistency, and documented human verification required before publishing Cartapacio releases.

## Requirements

### Requirement: Continuous integration strict verification
The repository MUST run one reusable verification workflow on every push and pull request on Ubuntu 26.04 that installs Node.js, Electron runtime/Playwright dependencies, gettext, and Debian packaging tooling and runs formatting, ESLint, `vue-tsc`, source line limits, Vitest, build, warning-free TypeDoc, OpenSpec strict validation, gettext catalog validation, and applicable E2E/packaging checks through the shared `scripts/verify/verify.sh` command list.

#### Scenario: Push or pull request runs the full strict suite
- **WHEN** a commit is pushed or a pull request is opened on any branch
- **THEN** the continuous integration workflow executes the same strict verification commands required by the project and fails the check if any command exits non-zero

#### Scenario: Shared verification command list stays in one place
- **WHEN** a contributor runs the local verification script or either GitHub workflow invokes the verification gate
- **THEN** all entry points run the same ordered strict command list from one repository definition

#### Scenario: Catalog drift fails continuous integration
- **WHEN** source strings change without a refreshed gettext template or complete shipped catalogs
- **THEN** the verification job fails before a change can be treated as ready

### Requirement: Mandatory release quality gate
The tag-triggered release workflow MUST complete the reusable strict verification gate before building archives or packages and MUST NOT publish any release asset when the gate fails.

#### Scenario: Release build waits for verification
- **WHEN** a matching `v*` tag is pushed
- **THEN** the verification job runs first and all build and publish jobs depend on its success

#### Scenario: Failed gate stops publication
- **WHEN** formatting, lint, typecheck, tests, build, docs, OpenSpec validation, or catalog validation fails for a release tag
- **THEN** no release asset is uploaded or published and the workflow exits non-zero

#### Scenario: Tag version guard remains mandatory
- **WHEN** a pushed release tag does not match the `package.json` version
- **THEN** the release workflow fails before building or publishing assets

### Requirement: Release metadata consistency
The release workflow or its metadata check MUST reject a release when `package.json` has no matching dated `CHANGELOG.md` section for the tag version or when the changelog comparison links for that version are missing.

#### Scenario: Matching version and changelog section pass
- **WHEN** `package.json` declares version `1.0.0`, the tag is `v1.0.0`, and `CHANGELOG.md` contains a dated `1.0.0` section with a comparison link
- **THEN** release metadata validation succeeds before publication

#### Scenario: Missing or mismatched changelog section fails
- **WHEN** a release tag matches `package.json` but `CHANGELOG.md` has no dated section for that version or lacks its comparison link
- **THEN** the release workflow fails before building or publishing assets

### Requirement: Release readiness checklist and manual verification record
Project documentation MUST include a release-readiness checklist page that lists version and changelog updates, the pre-1.0 string freeze and catalog checks, the full verification suite, completed manual UI verification, per-locale verification with any host-locale limitations recorded, archival of completed OpenSpec changes, and release asset verification.

#### Scenario: Contributor follows one checklist before tagging
- **WHEN** a contributor prepares a release
- **THEN** the checklist page names every required automated command, manual UI and locale verification step, metadata update, and asset smoke check in order

#### Scenario: Manual verification evidence is recorded before release
- **WHEN** manual UI or locale checks cannot be completed on the development host or are completed before tagging
- **THEN** the release record documents what was verified, on which host or desktop, and any limitation that must be completed before announcement

#### Scenario: Documentation links remain valid
- **WHEN** the checklist and verification documentation are updated
- **THEN** the documentation notebook validation test passes with valid front matter timestamps and relative links

### Requirement: Scenario coverage verification gate
The reusable verification workflow MUST run the scenario coverage gate after Vitest and Playwright reports are generated and MUST fail when scenario links are invalid, configured minimum coverage is not met, or the ratchet baseline decreases. The tag-triggered release workflow MUST block publication when this gate fails.

#### Scenario: CI runs coverage gate with both reports
- **WHEN** the verification workflow runs on a push or pull request
- **THEN** it generates Vitest and Playwright JSON reports and runs the full scenario coverage gate against them

#### Scenario: Broken evidence or coverage policy fails CI
- **WHEN** a linked test is missing or did not pass, coverage is below the configured minimum, or coverage falls below the stored baseline
- **THEN** the verification job exits non-zero and reports the failing scenario coverage condition

#### Scenario: Release waits for scenario coverage
- **WHEN** a matching release tag is pushed
- **THEN** the reusable verification workflow including the scenario coverage gate must pass before any release artifact is published

#### Scenario: Link integrity failures block local verification
- **WHEN** a contributor runs the shared verification script after changing specs or the coverage manifest
- **THEN** malformed or unknown scenario links fail the shared verification command even before full runner reports are available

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
