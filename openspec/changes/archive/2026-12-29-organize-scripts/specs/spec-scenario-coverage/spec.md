# Spec Delta

## MODIFIED Requirements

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
