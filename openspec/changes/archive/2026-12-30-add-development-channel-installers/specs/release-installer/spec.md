# Spec Delta

## ADDED Requirements

### Requirement: Development build publication workflow
A GitHub Actions workflow MUST run on pushes to `main` and manual dispatch to build Linux (`x86_64`, `aarch64`), macOS (`arm64`, `x64`), and Windows (`x64`) development artifacts, validate them, and create or update a GitHub prerelease tagged `dev`. Publication MUST upload the development assets with checksums and MUST NOT change the latest stable release.

#### Scenario: Main push updates the dev prerelease
- **WHEN** a commit is pushed to `main` or the workflow is dispatched manually
- **THEN** the workflow builds Linux tarballs plus locale catalogs, macOS `Cartapacio-dev-<arch>.zip` files, and `Cartapacio-dev-win32-x64.zip`, verifies their checksums/layout, and uploads or replaces them on the prerelease tagged `dev` with a warning that the build is unstable

#### Scenario: Stable latest release remains stable
- **WHEN** the development workflow publishes the `dev` prerelease
- **THEN** the `dev` release is marked prerelease and the installers' default `releases/latest` resolution continues to select the latest stable release

### Requirement: Linux development installer option
`install/install-linux.sh` MUST accept `--dev` to install the development artifacts from the `dev` prerelease tag using the same checksum verification, atomic replacement, and layout checks as stable installs. It MUST reject combining `--dev` with a pinned version, display the development warning, and support localized output and the existing download-base override.

#### Scenario: Linux dev installation uses dev assets
- **WHEN** a user runs `install-linux.sh --dev`
- **THEN** the installer prints a warning that development builds are unstable and used at the user's own risk, downloads `cartapacio-linux-<arch>.tar.gz`, its checksum, and locale catalogs from the `dev` release tag, verifies the checksum, and installs using the standard layout

#### Scenario: Linux dev conflicts with pinned version
- **WHEN** a user passes `--dev` together with `--version` or a version environment variable
- **THEN** the installer exits non-zero with a clear diagnostic before downloading or writing files

#### Scenario: Linux dev download failure is clear
- **WHEN** the `dev` prerelease assets cannot be downloaded
- **THEN** the installer exits non-zero with a development-specific diagnostic and leaves the existing installation untouched

### Requirement: Development channel documentation
Installation documentation MUST describe the `--dev` / `-Dev` development options, the `dev` prerelease source, the stability warning and user responsibility, and that development builds are not stable release candidates or auto-updates.

#### Scenario: Reader finds the development option
- **WHEN** a reader opens the installation guide
- **THEN** the guide documents `--dev` for Linux/macOS and `-Dev` for Windows, the `dev` prerelease tag, and the explicit warning about unstable builds

#### Scenario: Reader sees stable remains the default
- **WHEN** a reader uses the installer without a development flag
- **THEN** the documentation states that the default remains the latest stable GitHub release
