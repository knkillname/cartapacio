# Spec Delta

## MODIFIED Requirements

### Requirement: Debian package CI dry run
The verification workflow MUST build, validate, and upload Debian package dry-run artifacts for the supported Ubuntu 26.04 x86_64 and aarch64 runners inside the Linux matrix job for every push, pull request, manual dispatch, and reusable release verification call without publishing a GitHub Release.

#### Scenario: Ubuntu 26.04 builds and validates a Debian package
- **WHEN** the Linux verification matrix job runs on an Ubuntu 26.04 runner for its matrix architecture
- **THEN** it installs Debian packaging dependencies, builds Linux release assets with `scripts/release/linux/package-release.sh --arch "${{ matrix.arch }}" --output dist`, verifies the tarball/deb checksum, `dpkg-deb --info`, `Package`/`Version`/`Architecture` fields, MCP launcher/desktop/icon/locale/AppArmor/license contents, and fails on any missing or malformed output

#### Scenario: Debian dry-run artifact is downloadable
- **WHEN** the `.deb` validation succeeds on a push, pull request, or manual `workflow_dispatch`
- **THEN** the Linux matrix job uploads `deb-dry-run-<arch>` containing `cartapacio_<version>_<deb-arch>.deb` and its `.sha256` (including `deb-dry-run-x86_64` for `x86_64`) as a downloadable workflow artifact without creating a release tag

#### Scenario: Debian job cannot be skipped by repository variables
- **WHEN** the verification workflow is inspected or triggered
- **THEN** the Linux verification job has no job-level `if` condition, includes Debian build/validation/upload steps alongside RPM/Fedora validation, and runs on every trigger
