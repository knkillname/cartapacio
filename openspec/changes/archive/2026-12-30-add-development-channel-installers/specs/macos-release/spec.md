# Spec Delta

## ADDED Requirements

### Requirement: macOS development installer option
`install/install-macos.sh` MUST accept `--dev` to install `Cartapacio-dev-<arch>.zip` and its checksum from the `dev` prerelease tag, with the same checksum, ad-hoc signature, layout, and atomic replacement checks as stable installs. It MUST reject combining `--dev` with a pinned version and print a clear development warning.

#### Scenario: macOS dev installation uses dev assets
- **WHEN** a user runs `install-macos.sh --dev`
- **THEN** the installer prints a warning that the development build is unstable and used at the user's own risk, downloads `Cartapacio-dev-<arch>.zip` and its checksum from the `dev` release tag without resolving `releases/latest`, verifies the checksum and code signature, and installs into the standard layout

#### Scenario: macOS dev conflicts with pinned version
- **WHEN** a user passes `--dev` together with `--version` or a version environment variable
- **THEN** the installer exits non-zero with a clear diagnostic before downloading or writing files
