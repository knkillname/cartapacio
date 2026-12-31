# Spec Delta

## ADDED Requirements

### Requirement: Windows development installer option
`install/install-windows.ps1` MUST accept `-Dev` to install `Cartapacio-dev-win32-x64.zip` and its checksum from the `dev` prerelease tag, with the same checksum, archive-layout, atomic replacement, and shortcut behavior as stable installs. It MUST reject combining `-Dev` with a pinned version and print a clear development warning.

#### Scenario: Windows dev installation uses dev assets
- **WHEN** a user runs `install-windows.ps1 -Dev`
- **THEN** the installer prints a warning that the development build is unstable and used at the user's own risk, downloads `Cartapacio-dev-win32-x64.zip` and its checksum from the `dev` release tag without resolving `releases/latest`, verifies the checksum and archive layout, and installs using the standard portable layout

#### Scenario: Windows dev conflicts with pinned version
- **WHEN** a user passes `-Dev` together with `-Version` or a version environment variable
- **THEN** the installer exits with a clear error before downloading or writing files
