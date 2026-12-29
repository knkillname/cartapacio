# spec-scenario-coverage Specification

## Purpose

Provide a scenario-level coverage gate that links OpenSpec scenarios to concrete automated tests or manual verification evidence, measures automated scenario coverage, and enforces configurable minimum and ratchet policies without requiring every scenario to have a unit test.

## Requirements

### Requirement: Scenario coverage manifest and identity
`openspec/coverage.yaml` MUST define coverage policy and scenario evidence entries keyed by exact capability, requirement, and scenario names. The checker MUST extract all scenarios from `openspec/specs/**/spec.md`, reject unknown or duplicate scenario references, and treat scenarios absent from the manifest as uncovered rather than invalid.

#### Scenario: Manifest entry resolves to a current scenario
- **WHEN** a manifest entry names a capability, requirement, and scenario that exist in the main specs
- **THEN** the entry is accepted and associated with that scenario

#### Scenario: Unknown scenario reference is rejected
- **WHEN** a manifest entry names a capability, requirement, or scenario that does not exist in the main specs
- **THEN** the checker exits non-zero with the invalid reference identified

#### Scenario: Duplicate scenario references are rejected
- **WHEN** the manifest contains more than one entry for the same capability, requirement, and scenario
- **THEN** the checker exits non-zero and reports the duplicate

#### Scenario: Unlisted scenario remains valid but uncovered
- **WHEN** a current spec scenario has no manifest entry
- **THEN** the checker does not treat the manifest as malformed and reports that scenario as uncovered

### Requirement: Evidence links and validation
Each evidence entry MUST be an automated test link containing `runner`, `file`, and exact test `title`, or a manual link containing `document` and an existing `section`. Automated links MUST resolve to a passed test result in the current runner reports; missing, failed, skipped, or unmatched links MUST fail the gate. Manual links MUST resolve to an existing document section and MUST NOT count as automated coverage.

#### Scenario: Passed automated test covers a scenario
- **WHEN** a manifest entry links a scenario to a Vitest or Playwright test that exists in the current report and passed
- **THEN** the checker accepts the link and counts the scenario as automated-covered

#### Scenario: Failed, skipped, or missing test fails the gate
- **WHEN** an automated link matches a failed or skipped result or no result exists in the current reports
- **THEN** the checker exits non-zero and identifies the broken evidence link

#### Scenario: Renamed or removed test fails the gate
- **WHEN** a linked test title no longer exists in the current report for its file
- **THEN** the checker treats the link as unmatched and fails

#### Scenario: Manual link validates without covering automated percentage
- **WHEN** a scenario links to an existing section in a manual verification document
- **THEN** the link is accepted, the scenario is reported as manual-only, and it is not counted in automated coverage

#### Scenario: Missing manual section fails validation
- **WHEN** a manual link names a document or section that does not exist
- **THEN** the checker exits non-zero with the missing reference identified

### Requirement: Runner report ingestion and link resolution
The checker MUST ingest Vitest and Playwright JSON reports from the current runs, normalize notebook-relative test file paths and exact test titles, and support many-to-many links where multiple tests cover one scenario and one test covers multiple scenarios. A required runner report that is absent or unreadable MUST fail the coverage gate with an actionable diagnostic.

#### Scenario: Vitest and Playwright reports are recognized
- **WHEN** the checker receives valid Vitest and Playwright JSON reports containing passing tests
- **THEN** links using either runner resolve against their respective report

#### Scenario: Missing runner report fails with guidance
- **WHEN** a manifest link needs a runner whose report was not supplied or cannot be read
- **THEN** the checker exits non-zero and states which runner report is required

#### Scenario: Many-to-many links count scenarios once
- **WHEN** one scenario has multiple passing test links and another passing test is linked to several scenarios
- **THEN** every linked scenario is counted once and the test is reusable across links

### Requirement: Scenario coverage calculation and reporting
Scenario coverage MUST equal the number of scenarios with at least one passed linked automated test divided by the total number of scenarios in the main specs. The checker MUST report global and per-spec percentages, covered and total counts, uncovered scenarios, and manual-only scenarios in deterministic human-readable and JSON output.

#### Scenario: Coverage uses all main-spec scenarios
- **WHEN** coverage is calculated
- **THEN** the denominator includes every requirement scenario in `openspec/specs/**/spec.md`, including scenarios without manifest entries

#### Scenario: Covered scenario counted once
- **WHEN** a scenario has two passing linked tests
- **THEN** it contributes exactly one to the covered-scenario count

#### Scenario: Report separates uncovered and manual-only counts
- **WHEN** the checker reports results
- **THEN** it lists covered, uncovered, and manual-only scenarios separately and prints matching per-spec and global totals

### Requirement: Minimum percentage and ratchet policy
Coverage policy MUST define a positive minimum percentage and a non-decreasing baseline ratio. The checker MUST fail when current coverage is below the minimum or below the stored baseline, MUST reject missing or invalid policy values, and MUST provide an explicit reviewed baseline update command that changes baseline metadata without changing scenario links.

#### Scenario: Below minimum fails
- **WHEN** current automated scenario coverage is lower than the configured minimum percentage
- **THEN** the checker exits non-zero and reports current and required percentages

#### Scenario: At or above minimum passes
- **WHEN** current coverage is at least the configured minimum and at least the stored baseline
- **THEN** the coverage policy check passes

#### Scenario: Ratchet blocks coverage regression
- **WHEN** current coverage is above the minimum but lower than the stored baseline ratio
- **THEN** the checker exits non-zero and reports the regression

#### Scenario: Invalid or missing policy fails
- **WHEN** the manifest has no positive minimum percentage or no valid baseline
- **THEN** the checker exits non-zero with a policy diagnostic

#### Scenario: Baseline update preserves links
- **WHEN** the user runs the explicit baseline update command after a passing coverage run
- **THEN** only baseline metadata is updated to the current covered and total values and all scenario links remain intact

### Requirement: Coverage command integration
The repository verify command MUST validate manifest and scenario link integrity, and the automated coverage command MUST accept Vitest and Playwright report paths, emit deterministic output, and exit non-zero on any validation, coverage, or policy failure. CI and release verification MUST run the full coverage gate after the automated suites produce reports.

#### Scenario: Shared verify checks link integrity
- **WHEN** `scripts/verify/verify.sh` runs without test reports
- **THEN** it validates manifest syntax and scenario references and fails if links are malformed or point to unknown scenarios

#### Scenario: Coverage command accepts report inputs
- **WHEN** the coverage command is invoked with Vitest and Playwright JSON report paths
- **THEN** it validates evidence links, calculates coverage, applies policy, and returns a deterministic human or JSON result

#### Scenario: Command failure propagates
- **WHEN** any manifest, evidence, coverage, or policy check fails
- **THEN** the command exits non-zero and the surrounding verification workflow fails
