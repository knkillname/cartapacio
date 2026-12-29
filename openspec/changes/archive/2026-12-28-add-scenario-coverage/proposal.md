# Proposal

## Why

The repository tracks 31 OpenSpec specifications with hundreds of requirements and scenarios, and the existing parity audit only proves that each specification has some automated evidence somewhere. It does not prove which concrete scenarios are exercised by passing tests, allow a deliberate percentage threshold, or surface scenarios that have no automated test. A scenario-level coverage gate provides that missing traceability without requiring every scenario to have a unit test.

## What Changes

- Add a machine-readable `openspec/coverage.yaml` manifest that links OpenSpec scenarios to concrete automated tests (Vitest or Playwright) or to a section of a manual verification document.
- Require each automated test link to resolve to an exact test file and test title in the current runner reports, and require the linked test to have passed; failed, skipped, missing, or renamed tests invalidate the link and fail the gate.
- Add a scenario coverage checker that extracts all scenarios from `openspec/specs/`, validates the manifest, computes global and per-spec automated coverage as `covered scenarios / total scenarios`, and reports uncovered and manual-only scenarios.
- Allow scenarios without a test, but enforce a configurable minimum coverage percentage plus a non-decreasing ratchet baseline; manual evidence is reported separately and never counted as automated coverage.
- Generate Vitest and Playwright JSON reports in the verification workflow and run the full coverage gate after both suites; keep a static manifest/spec validation check in the shared local verification command.
- Seed the initial manifest with the currently automated scenario links, measure the baseline, and configure the initial policy without fabricating coverage for untested or manual-only scenarios.
- Document the manifest format, commands, reporting, baseline policy, and the distinction between scenario coverage, code coverage, and manual verification.

## Capabilities

### New Capabilities

- `spec-scenario-coverage`: scenario identity and manifest schema, evidence link validation, Vitest/Playwright report ingestion, scenario coverage calculation, minimum-percentage and ratchet policy, uncovered/manual reporting, and tooling behavior.

### Modified Capabilities

- `release-readiness`: the continuous integration and release gates also require the scenario coverage check after automated test reports are generated, and block verification/release publication when links are invalid or the configured threshold/ratchet fails.

## Impact

- New tooling under `scripts/` (checker and supporting modules), a versioned `openspec/coverage.yaml` policy/manifest, npm scripts for report generation/coverage checks, and Vitest/Playwright reporter configuration.
- CI verification workflow changes to collect runner reports after Vitest and Playwright and run the coverage gate; the release workflow inherits the same gate through its reusable verify job.
- Tests and fixtures for scenario extraction, manifest validation, report matching, coverage calculation, threshold/ratchet enforcement, CLI output, and workflow integration.
- Documentation updates for verification, spec parity, and contributor workflow; no changes to OpenSpec CLI behavior, application runtime behavior, or user-facing notebooks.
