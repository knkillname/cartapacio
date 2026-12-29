# Spec Delta

## MODIFIED Requirements

### Requirement: Windows PowerShell installer
The repository MUST provide `install/install-windows.ps1` at a stable raw GitHub URL that installs Cartapacio from GitHub Releases with a one-line PowerShell command, downloads the matching ZIP and `.sha256`, verifies the checksum and archive layout, prints a notice that Windows builds are unsigned, and installs under `%LOCALAPPDATA%\Programs\Cartapacio` or a custom install directory without administrator privileges.

#### Scenario: Latest release installs with one PowerShell command
- **WHEN** a user on Windows runs the documented `irm ... | iex` or equivalent one-line PowerShell command
- **THEN** the script downloads the matching ZIP and checksum from the latest GitHub Release, verifies them and the archive layout, prints how to continue past an unknown-publisher or SmartScreen warning, and installs Cartapacio without Microsoft Store, MSIX, NSIS, or administrator rights

#### Scenario: Pinned version and custom install directory work
- **WHEN** the user supplies a pinned version or custom install directory through the documented script parameter or environment variable
- **THEN** the script downloads assets from that release tag and installs under the requested directory while preserving the same checksum and archive checks

#### Scenario: Checksum or archive failure aborts installation
- **WHEN** the downloaded archive does not match its published SHA-256, is missing a checksum, or fails archive extraction or layout validation
- **THEN** the script exits non-zero and leaves any previously installed files and user data untouched

### Requirement: Windows shortcuts, context menu, updates, and uninstall
The PowerShell installer MUST create Start Menu and optional Desktop shortcuts plus a per-user Explorer folder context-menu entry that opens folders in Cartapacio, support idempotent in-place updates and same-version reinstalls without touching user notebooks/preferences/state/Trash, and provide an uninstall mode that removes installed files, shortcuts, and registry entries.

#### Scenario: Context-menu folder launch uses the normal path flow
- **WHEN** the per-user Explorer context-menu command is invoked with a folder path
- **THEN** the installed `Cartapacio.exe` receives the quoted folder path and opens it through the validated notebook workspace flow

#### Scenario: Rerunning the installer updates or repairs the app
- **WHEN** the user reruns the PowerShell installer for a newer or identical version, including when installed files are damaged
- **THEN** the script verifies the release again, replaces the installed application files atomically, and preserves user notebooks, preferences, state, and Trash

#### Scenario: Failed update leaves previous installation untouched
- **WHEN** an update fails during download, checksum verification, archive extraction, or replacement
- **THEN** the script exits non-zero before replacing existing application files and leaves the previous installation usable

#### Scenario: Uninstall removes application artifacts only
- **WHEN** Windows CI invokes the installer's uninstall mode
- **THEN** installed application files, shortcuts, and per-user registry entries are removed while user notebooks, preferences, state, and Trash remain unchanged

### Requirement: Windows unsigned release builds
Tag releases MUST package `Cartapacio.exe` without Authenticode signing and MUST NOT require code-signing credentials; documentation MUST disclose that Windows may show an unknown-publisher or SmartScreen warning and how to continue. Pull-request and main-branch CI MUST use unsigned development artifacts, and tag releases MUST validate archive/checksum and run installer smoke before publication.

#### Scenario: Unsigned Windows CI remains testable
- **WHEN** a push or pull request runs the Windows CI job without certificate secrets
- **THEN** it builds and tests an unsigned portable ZIP and runs the PowerShell install/update/uninstall smoke checks without publishing release assets

#### Scenario: Unsigned tag release is packaged and verified
- **WHEN** a matching version tag runs the Windows release job without signing secrets
- **THEN** the workflow creates the unsigned portable ZIP and checksum, validates archive layout and checksum, runs the PowerShell installer smoke, and blocks publication if validation fails

#### Scenario: Tag release works without signing credentials
- **WHEN** a tag release reaches the Windows job without signing secrets
- **THEN** the job continues with an unsigned artifact and does not fail for missing credentials

### Requirement: Windows release assets and publication
The release workflow MUST publish `Cartapacio-<version>-win32-x64.zip` and its matching `.sha256` file, validate archive contents and checksum, document that the Windows build is unsigned, and block publication when the Windows artifact, checksum, installer smoke, or archive validation fails.

#### Scenario: Release publishes Windows asset
- **WHEN** a matching version tag release builds unsigned Windows x64 artifacts
- **THEN** the GitHub Release includes `Cartapacio-<version>-win32-x64.zip` and its `.sha256` after archive validation and installer smoke

#### Scenario: Missing or invalid Windows asset blocks publication
- **WHEN** the ZIP or checksum is missing, the PowerShell installer smoke fails, or archive checksum/layout validation fails
- **THEN** the release publication step fails before creating or updating the GitHub Release

### Requirement: Windows CI verification and Ubuntu-local testability
CI MUST run a Windows x64 verification job executing cross-platform unit/component tests, Electron E2E, staging, PowerShell install/update/uninstall smoke, and unsigned artifact validation, while Ubuntu 26.04 MUST be sufficient for pure platform/storage helper tests, fixture-based staging tests, and static installer contract checks. Linux-only Debian packaging suites MUST remain enforced on Linux and be explicitly guarded on Windows.

#### Scenario: Windows runner executes the cross-platform and installer gates
- **WHEN** CI runs on the Windows x64 runner
- **THEN** formatting, lint, typecheck, cross-platform Vitest suites, production build, Windows staging, PowerShell installer smoke, and Electron E2E pass with platform-specific guards documented

#### Scenario: CI dry run uploads a downloadable Windows artifact
- **WHEN** the verification workflow runs on a push, pull request, or manual `workflow_dispatch` without creating a release tag
- **THEN** the Windows x64 job builds an unsigned portable ZIP and uploads the ZIP, checksum, and validation logs as downloadable workflow artifacts without publishing a GitHub Release

#### Scenario: Ubuntu validates Windows logic without Windows tools
- **WHEN** a contributor runs the local Ubuntu verification suite without Windows
- **THEN** injected-platform storage/locale/path tests, fixture-based Windows staging tests, and static PowerShell installer contract checks pass, while real Windows filesystem, packaged launch, and PowerShell install/update/uninstall registry/shortcut behavior remain Windows CI/host tasks
