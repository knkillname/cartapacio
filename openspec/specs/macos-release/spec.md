# macos-release Specification

## Purpose

Provide a direct-download macOS release path for Cartapacio: macOS host parity, a native app bundle with deterministic staging and ZIP archives, a one-line bash installer/updater from GitHub Releases, ad-hoc signing with clear not-notarized disclosure, release publication, and CI verification that remains testable from Ubuntu with fixtures.

## Requirements

### Requirement: macOS Electron host parity
The macOS build MUST load the renderer from a valid file URL, use macOS app user-data/cache roots without Linux XDG or `gsettings`, resolve the interface locale from Electron/macOS locale data when environment variables are absent, and preserve IPC, sandbox, external URL allowlist, and asset safety policies.

#### Scenario: Locale and appearance work without Linux environment variables
- **WHEN** the packaged app starts from Finder without `LANG`, `LC_ALL`, or `gsettings`
- **THEN** it resolves the preferred macOS/Electron locale to a shipped catalog when available, follows `nativeTheme`, and does not start a Linux appearance subprocess

#### Scenario: Storage and security remain isolated
- **WHEN** the macOS app starts and loads a page
- **THEN** config, state, data, and cache use the app user-data/cache roots, the renderer is loaded through a valid file URL, and renderer navigation, network requests, external links, and notebook assets follow the same validated boundaries as Linux

### Requirement: macOS Finder folder opening
The macOS app MUST accept notebook folders delivered through Finder `open-file` events before and after app readiness and preserve single-instance and `activate` window behavior while validating paths through the normal workspace authorization flow.

#### Scenario: Finder opens a notebook folder
- **WHEN** macOS delivers a folder path through `open-file`, either before the app is ready or while a window is already open
- **THEN** Cartapacio validates the path and opens that folder as the active notebook, rejecting hidden, symlink, and non-directory paths without bypassing workspace authorization

### Requirement: macOS app bundle staging and ZIP packaging
The repository MUST provide a cross-platform staging step that transforms an Electron.app distribution into `Cartapacio.app` with the Cartapacio bundle identifier, name, version, executable name, `Info.plist`, `.icns` icon, bundled renderer/main resources, shipped locale catalogs, `LICENSE`, and `cartapacio-mcp` launcher, and macOS packaging MUST produce arm64 and x64 ZIP release assets with SHA-256 checksums.

#### Scenario: Ubuntu fixture staging validates the bundle contract
- **WHEN** the macOS staging test runs on Ubuntu 26.04 against a fixture Electron.app tree and placeholder macOS assets
- **THEN** it verifies the resulting `Cartapacio.app` directory layout, renamed executable, `Info.plist` identity/version/icon keys, resource and locale placement, MCP launcher presence, and absence of Electron's default app archive without requiring macOS tools

#### Scenario: macOS runner builds launchable ZIP archives
- **WHEN** the macOS packaging job runs on an arm64 or x64 macOS runner
- **THEN** it produces `Cartapacio-<version>-<arch>.zip` and `.sha256` with `Cartapacio.app` and the expected resources inside, and the staged app launches for a fixture notebook smoke check

### Requirement: macOS one-line installer
The repository MUST provide `install/install-macos.sh` at a stable raw GitHub URL that installs Cartapacio from GitHub Releases with a bash command, detects arm64 or x64, downloads the matching ZIP and `.sha256`, verifies the checksum and ad-hoc app signature, prints a notice that macOS builds are ad-hoc signed and not notarized, and installs `Cartapacio.app` under `~/Applications` or a custom `--prefix` plus a `cartapacio-mcp` launcher.

#### Scenario: Latest release installs with one bash command
- **WHEN** a user on macOS runs the documented `curl` or `wget` command piped to `bash`
- **THEN** the script downloads the matching architecture ZIP and checksum from the latest GitHub Release, verifies them and the ad-hoc app signature, prints how to allow the app if macOS blocks it, and installs `Cartapacio.app` and the MCP launcher without requiring a Mac App Store or preinstalled Cartapacio

#### Scenario: Pinned version and custom prefix work
- **WHEN** the user passes `--version <version>` or `--prefix <dir>` after `bash -s --`
- **THEN** the script downloads assets from that release tag and installs the app and MCP launcher under the requested prefix instead of the defaults

#### Scenario: Checksum or signature failure aborts installation
- **WHEN** the downloaded archive does not match its published SHA-256, is missing a checksum, or fails ad-hoc code-signature verification
- **THEN** the script exits non-zero and leaves any previously installed app and user files untouched

### Requirement: macOS in-place updates and reinstall
Rerunning `install/install-macos.sh` MUST update or reinstall an existing Cartapacio installation atomically for the latest or requested version, keep at most one PATH block when `--no-modify-path` is not passed, and preserve notebooks, preferences, window state, and Trash outside the application bundle.

#### Scenario: Rerunning the installer updates or repairs the app
- **WHEN** a user reruns the install command for a newer or identical version, including when the installed app is damaged or incomplete
- **THEN** the script verifies the release again, atomically replaces `Cartapacio.app` and the MCP launcher, and reports success while preserving user notebooks, preferences, state, and Trash

#### Scenario: Failed update leaves previous installation untouched
- **WHEN** an update fails during download, checksum verification, code-signature verification, or archive validation
- **THEN** the script exits non-zero before replacing the existing app or launcher and leaves the previous installation usable

### Requirement: macOS ad-hoc signing for release builds
Tag releases MUST ad-hoc sign the macOS application bundle so it runs on Apple Silicon without requiring Developer ID or notarization credentials. Pull-request and main-branch CI MUST use the same ad-hoc signed build, and release jobs MUST NOT require signing secrets.

#### Scenario: Ad-hoc development CI remains testable
- **WHEN** a push or pull request runs the macOS CI job without signing secrets
- **THEN** the job builds and ad-hoc signs a development app, runs the cross-platform tests and Electron E2E smoke, and does not publish release artifacts

#### Scenario: Tag release builds ad-hoc without credentials
- **WHEN** a matching version tag runs the macOS release job without signing secrets
- **THEN** the job ad-hoc signs, validates, and uploads the release ZIP and checksum without failing for missing credentials

### Requirement: macOS signature verification and Gatekeeper disclosure
Official tag releases MUST verify the ad-hoc code signature before creating the final archive, MUST NOT require Apple notarization, and MUST document that macOS can flag the build as from an unidentified developer and how to allow it from System Settings or remove quarantine.

#### Scenario: Ad-hoc tag release is verified and packaged
- **WHEN** a matching version tag runs the macOS release job
- **THEN** the workflow ad-hoc signs and verifies the app, creates the ZIP and checksum, and blocks publication if code-signature or archive validation fails

#### Scenario: Release documentation explains macOS approval
- **WHEN** a user reads the installation documentation or runs the installer
- **THEN** it discloses that the build is ad-hoc signed and not notarized and explains how to allow the app in System Settings > Privacy & Security > Open Anyway or with `xattr -dr com.apple.quarantine`

### Requirement: macOS release assets and publication
The release workflow MUST publish ad-hoc signed `Cartapacio-<version>-arm64.zip`, `Cartapacio-<version>-x64.zip`, and matching `.sha256` files for both architectures, and MUST block publication when either ZIP, checksum, code-signature verification, or bundle validation fails.

#### Scenario: Release publishes both macOS architectures
- **WHEN** a matching version tag release builds macOS arm64 and x64 artifacts
- **THEN** the GitHub Release includes both ZIP files and their `.sha256` files after ad-hoc signing and archive validation

#### Scenario: Missing or invalid macOS asset blocks publication
- **WHEN** either architecture's ZIP, checksum, code-signature verification, or bundle validation fails
- **THEN** the release publication step fails before creating or updating the GitHub Release

### Requirement: macOS CI verification and Ubuntu-local testability
CI MUST run macOS arm64 and x64 verification jobs that execute cross-platform unit/component tests, Electron E2E, installer/update failure-path tests, and ad-hoc packaging orchestration checks, while Ubuntu 26.04 MUST be sufficient for pure host tests, fixture-based bundle staging tests, and fake-tool installer script tests. Linux-only Debian packaging suites MUST remain enforced on Linux and be explicitly guarded on non-Linux runners.

#### Scenario: macOS runners execute the cross-platform gates
- **WHEN** CI runs on macOS arm64 and x64 runners
- **THEN** formatting, lint, typecheck, cross-platform Vitest suites, production build, ad-hoc packaging, installer/update smoke tests, and Electron E2E pass with platform-specific guards documented

#### Scenario: CI dry run uploads downloadable macOS artifacts
- **WHEN** the verification workflow runs on a push, pull request, or manual `workflow_dispatch` without creating a release tag
- **THEN** the macOS arm64 and x64 jobs build ad-hoc signed ZIP packages and upload the ZIPs, checksums, and validation logs as downloadable workflow artifacts without publishing a GitHub Release

#### Scenario: Ubuntu validates macOS logic without macOS tools
- **WHEN** a contributor runs the local Ubuntu verification suite without a Mac
- **THEN** host adapter tests with injected platform/Electron behaviors, fixture-based macOS bundle staging tests, and stubbed installer script tests pass, and the suite reports that real macOS packaging, ad-hoc signing, and launch remain CI/host tasks

### Requirement: macOS development installer option
`install/install-macos.sh` MUST accept `--dev` to install `Cartapacio-dev-<arch>.zip` and its checksum from the `dev` prerelease tag, with the same checksum, ad-hoc signature, layout, and atomic replacement checks as stable installs. It MUST reject combining `--dev` with a pinned version and print a clear development warning.

#### Scenario: macOS dev installation uses dev assets
- **WHEN** a user runs `install-macos.sh --dev`
- **THEN** the installer prints a warning that the development build is unstable and used at the user's own risk, downloads `Cartapacio-dev-<arch>.zip` and its checksum from the `dev` release tag without resolving `releases/latest`, verifies the checksum and code signature, and installs into the standard layout

#### Scenario: macOS dev conflicts with pinned version
- **WHEN** a user passes `--dev` together with `--version` or a version environment variable
- **THEN** the installer exits non-zero with a clear diagnostic before downloading or writing files

