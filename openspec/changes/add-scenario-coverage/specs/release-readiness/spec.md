# Spec Delta

## ADDED Requirements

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
