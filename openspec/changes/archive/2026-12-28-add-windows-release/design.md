# Design

## Context

`NodePlatformPaths` already maps non-Linux platforms to app user-data/cache roots and `getPlatformCapabilities` already treats non-Linux as app-data with `nativeTheme`. The main process still builds a renderer URL with string concatenation, locale discovery relies on Unix environment variables, `NodeStorageAdapter` calls directory `fsync` and hard links unconditionally, and the release pipeline has no Windows packaging or installer. See `proposal.md - Why` for the direct GitHub distribution motivation.

## Goals / Non-Goals

**Goals:**

- Deliver a downloadable Windows x64 portable ZIP and a one-line PowerShell install/update/uninstall flow that opens notebooks and preserves user data without administrator privileges.
- Keep core storage semantics atomic and safe while making the Node adapter capability-aware for Windows filesystem differences.
- Give Ubuntu-only contributors a strong fixture/unit/static test loop while requiring a real Windows runner for filesystem, install/update/uninstall, signature, and packaged launch evidence.

**Non-Goals:**

- Microsoft Store/MSIX publishing, NSIS/MSI installers, Windows ARM64 builds, or a Windows service.
- Bundling a Node.js runtime inside the desktop app; `cartapacio-mcp` continues to document Node.js 22+ as a separate CLI prerequisite.
- Replacing Linux release scripts or adding browser/Android adapters.

## Decisions

- Extract the renderer URL builder to `pathToFileURL` and inject Electron's Windows locale/preferred-language values into the existing locale adapter so core and adapter tests stay platform-injectable.
- Make `NodeStorageAdapter` capability-aware: detect/ignore unsupported directory `fsync` with a recorded capability, use a safe exclusive-create fallback when hard links are unavailable, preserve byte/conflict semantics, and reject symlink/junction/case-collision targets through real Windows CI tests. Linux keeps its existing atomic durable path.
- Use Node-based cross-platform staging under `scripts/` with platform-specific native finalization. On Ubuntu, staging runs with a fixture Electron Windows tree and validates `Cartapacio.exe`, `resources/app`, locale catalogs, `LICENSE`, `.ico`, and `cartapacio-mcp.cmd`; the real Windows build runs on a Windows CI runner with the actual Electron Windows distribution and creates `Cartapacio-<version>-win32-x64.zip`.
- Distribute only the portable ZIP from GitHub Releases. `install-windows.ps1` at a stable raw GitHub URL performs both installation and updates: it downloads ZIP and checksum, verifies SHA-256 and Authenticode signature with `Get-AuthenticodeSignature`, extracts atomically under `%LOCALAPPDATA%\Programs\Cartapacio` (or a documented parameter), creates Start Menu/optional Desktop shortcuts and HKCU Explorer folder context-menu entries, manages an uninstall mode, and preserves user app data. No NSIS or official store is needed.
- Test the PowerShell script end to end on the Windows runner for install, update, same-version reinstall, shortcut/context-menu creation, uninstall cleanup, and data preservation. On Ubuntu, test staging fixtures and static script contracts (parameters, asset names, checksum/signature checks) without requiring PowerShell or Windows; use fake download/tool shims for any shell-independent logic.
- Run the Windows x64 job on push, pull request, and manual `workflow_dispatch`, uploading the unsigned portable ZIP, checksum, and validation logs with `actions/upload-artifact`. Contributors on Ubuntu can download and inspect real Windows bundles and installer smoke logs from an Actions run without a tag; signed tag publication remains a separate fail-closed path.
- Keep signing credentials in tag release secrets only. Sign `Cartapacio.exe` before zipping with `signtool` and trusted timestamping; verify with `signtool`/PowerShell signature validation. PR/main builds unsigned artifacts and never publish.
- Publish `Cartapacio-<version>-win32-x64.zip` and `.sha256`; validate archive contents, checksum, signature, and installer smoke before joining the release asset gate. Existing Linux/Debian tests are explicitly guarded on Windows.

```mermaid
classDiagram
  class WindowsHostAdapter {
    +rendererUrl()
    +windowsLocale()
    +openPathCliAndSecondInstance()
    +appDataRoots()
  }
  class NodeStorageAdapter {
    +capabilityAwareFsyncDir()
    +safeExclusiveCreate()
    +atomicReplace()
    +containmentAndCaseChecks()
  }
  class WindowsBundleStager {
    +stageElectronDist()
    +addResourcesAndLocales()
    +writeMcpCmd()
    +writeIcon()
    +createZip()
  }
  class PowerShellInstaller {
    +installLatest()
    +installPinned()
    +updateInPlace()
    +createShortcutsAndContextMenu()
    +uninstall()
  }
  class AuthenticodeSigner {
    +signExecutable()
    +verifySignature()
  }
  class WindowsCiWorkflow {
    +windowsUnitAndE2E()
    +stagingAndInstallerSmoke()
    +uploadDryRunArtifacts()
    +signedTagRelease()
    +publishZipAsset()
  }
  WindowsHostAdapter --> NodeStorageAdapter : platform capabilities
  WindowsCiWorkflow --> WindowsBundleStager : builds on Windows
  PowerShellInstaller --> WindowsBundleStager : consumes ZIP
  WindowsBundleStager --> AuthenticodeSigner : signs before ZIP
  WindowsCiWorkflow --> PowerShellInstaller : exercises install/update/remove
  WindowsCiWorkflow --> AuthenticodeSigner : gates publication
```

The design follows **SOLID** by isolating host APIs, storage primitives, bundle staging, PowerShell installation/update, signing, and release publication; **DRY** by reusing shared Electron resources, locale compilation, release asset validation, and platform path adapters; and **KISS** by distributing one portable ZIP with a self-contained PowerShell command instead of a store package or NSIS/MSIX pipeline.

## Risks / Trade-offs

- [Windows filesystem semantics cannot be validated on Ubuntu] -> Keep adapter logic injectable and pure-tested on Ubuntu, then require a Windows CI job to exercise real saves, renames, collisions, symlinks/junctions, PowerShell install, and packaged launch.
- [Unsigned binaries trigger SmartScreen warnings] -> Sign official tag `Cartapacio.exe` with Authenticode and timestamping, fail closed without secrets, verify the signature before zipping, and document that reputation is external to CI.
- [PowerShell execution policy or `iex` usage can confuse users] -> Document the exact one-line command, support running the downloaded script file with parameters, display clear verification steps, and keep the script readable and dependency-free beyond built-in PowerShell/Windows tools.
- [Bundling MCP Node runtime would bloat the app and weaken fuses] -> Ship `cartapacio-mcp.cmd` with Node.js 22+ validation and document the prerequisite; desktop remains usable without Node.
- [Case-insensitive collisions can surprise notebook authors] -> Detect conflicting case variants before writes/renames on Windows and fail safely with a clear error rather than overwriting unrelated pages.
- [Adding Windows jobs increases CI time and exposes Linux-only test assumptions] -> Use explicit platform guards and a shared cross-platform verification command, retaining Linux as the full Debian packaging gate.

## Open Questions

None blocking implementation; the exact Windows runner image and PowerShell invocation syntax can be pinned during implementation while keeping the ZIP + `install-windows.ps1` contract.
