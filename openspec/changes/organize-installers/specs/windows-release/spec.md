# Spec Delta

## MODIFIED Requirements

### Requirement: Windows PowerShell installer
The repository MUST provide `install/install-windows.ps1` at a stable raw GitHub URL that installs Cartapacio from GitHub Releases with a one-line PowerShell command, downloads the matching ZIP and `.sha256`, verifies the checksum and Authenticode signature, and installs under `%LOCALAPPDATA%\Programs\Cartapacio` or a custom install directory without administrator privileges.

#### Scenario: Latest release installs with one PowerShell command
- **WHEN** a user on Windows runs the documented `irm ... | iex` or equivalent one-line PowerShell command
- **THEN** the script downloads the matching ZIP and checksum from the latest GitHub Release, verifies them and the signature of `Cartapacio.exe`, and installs Cartapacio without Microsoft Store, MSIX, NSIS, or administrator rights

#### Scenario: Pinned version and custom install directory work
- **WHEN** the user supplies a pinned version or custom install directory through the documented script parameter or environment variable
- **THEN** the script downloads assets from that release tag and installs under the requested directory while preserving the same verification checks

#### Scenario: Checksum or signature failure aborts installation
- **WHEN** the downloaded archive does not match its published SHA-256, is missing a checksum, or `Cartapacio.exe` fails Authenticode verification
- **THEN** the script exits non-zero and leaves any previously installed files and user data untouched
