# Spec Delta

## ADDED Requirements

### Requirement: Debian package CI dry run
The verification workflow MUST build, validate, and upload a Debian package dry-run artifact on an Ubuntu 26.04 x86_64 runner for every push, pull request, manual dispatch, and reusable release verification call without publishing a GitHub Release.

#### Scenario: Ubuntu 26.04 builds and validates a Debian package
- **WHEN** the verification workflow runs on an Ubuntu 26.04 runner
- **THEN** the `deb` job installs Debian packaging dependencies, builds Linux release assets with `scripts/release/linux/package-release.sh --arch x86_64 --output dist`, verifies the `.deb` checksum, `dpkg-deb --info`, `Package`/`Version`/`Architecture` fields, MCP launcher/desktop/icon/locale/AppArmor/license contents, and fails on any missing or malformed output

#### Scenario: Debian dry-run artifact is downloadable
- **WHEN** the `.deb` validation succeeds on a push, pull request, or manual `workflow_dispatch`
- **THEN** the workflow uploads `deb-dry-run-x86_64` containing `cartapacio_<version>_amd64.deb` and its `.sha256` as a downloadable workflow artifact without creating a release tag

#### Scenario: Debian job cannot be skipped by repository variables
- **WHEN** the verification workflow is inspected or triggered
- **THEN** the Debian package job has no job-level `if` condition and runs alongside the other platform build jobs
