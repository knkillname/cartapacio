# Spec Delta

## MODIFIED Requirements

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
