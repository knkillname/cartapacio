# Spec Delta

## MODIFIED Requirements

### Requirement: Strict static analysis and formatting
The TypeScript project MUST include versioned strict lint, formatting, typecheck, and test configuration so that formatting, ESLint across all sources including core/renderer import boundaries, `vue-tsc` strict checking, tests, and the production build complete without errors or warnings in the development environment.

#### Scenario: Strict quality checks pass
- **WHEN** `scripts/verify/verify.sh` runs inside the development environment
- **THEN** formatting, lint, typecheck, tests, build, documentation validation, OpenSpec validation, and catalog validation exit with status code 0

#### Scenario: Strict lint settings are part of the repository
- **WHEN** the repository is inspected
- **THEN** the ESLint, Prettier, TypeScript, and Vitest configuration files are versioned alongside the package manifest
