# Design

## Context

The main process already abstracts platform storage roots through `NodePlatformPaths`, skips Linux `gsettings` off Linux, retains the application menu on macOS, and keeps a macOS `activate`/window lifecycle branch. The renderer URL currently uses `file://${join(...)}`, macOS Finder launches rely on Electron `open-file` events rather than CLI arguments, and locale discovery only reads Unix-style environment variables. See `proposal.md - Why` for the direct GitHub distribution motivation.

## Goals / Non-Goals

**Goals:**

- Make the existing Electron/Vue application behave as a native downloadable macOS desktop app without publishing to any store.
- Provide a signed/notarized ZIP plus a one-line bash installer/updater that mirrors the existing Linux install/update experience.
- Stage and validate `Cartapacio.app` and installer logic on Ubuntu through deterministic fixtures, while running real build/sign/notarize/E2E/install checks on GitHub macOS runners.

**Non-Goals:**

- Mac App Store submission, sandboxing for store review, Homebrew distribution, or DMG creation.
- Auto-update daemons, background update services, or a separate macOS renderer/main implementation.
- Local macOS builds on an Ubuntu-only developer workstation or weakening Linux release gates.

## Decisions

- Use a Node-based cross-platform staging module with native finalization commands (`codesign`, `xcrun notarytool`, `stapler`, `ditto`/`zip`) invoked only on Darwin. Ubuntu tests exercise the staging module with a fixture `Electron.app` tree and fake tool-runner injection; macOS CI exercises the real commands.
- Generate the renderer URL with `pathToFileURL` and extract the platform-neutral URL helper so Linux, macOS, and Windows cannot drift.
- Add a pure `HostOpenQueue`/loader path for macOS `app.on('open-file')` events before and after ready and inject macOS/Electron locale values (`app.getLocale()`, preferred system languages) into the existing locale adapter instead of importing Electron into core or adapter logic.
- Keep the app bundle layout minimal: rename the Electron executable to `Cartapacio`, replace `Info.plist` from a versioned template, bundle an `.icns` icon (derived from the existing app icon source and checked as a build input), leave Debian packaging and Launcher layouts untouched, and include `cartapacio-mcp` as a macOS executable wrapper that validates Node.js 22+.
- Publish ZIP archives only: `Cartapacio-<version>-arm64.zip` and `Cartapacio-<version>-x64.zip` with `.sha256`. Avoid DMG/hdiutil because direct GitHub downloads plus the bash installer cover both download-and-run and command-line install/update paths with less packaging machinery.
- Provide `install-macos.sh` at the repository root as the direct-download installer/updater, analogous to the Linux `install.sh`: accept `--version`, `--prefix`, and `--no-modify-path`; detect `arm64`/`x86_64`; download the ZIP and checksum from GitHub Releases; verify SHA-256, `codesign --verify`, `spctl --assess`, and `stapler validate`; install atomically into `~/Applications/Cartapacio.app` or the prefix; install the MCP launcher under the prefix's `bin` and manage PATH idempotently; preserve user data outside the bundle.
- Use ad-hoc signing for pull request/main CI so arm64 macOS runners can launch the staged app; official tag builds use Developer ID signing with a hardened-runtime entitlements file, notarize and staple the app, then create the final ZIP and verify with `codesign --verify --deep --strict`, `spctl --assess`, and `xcrun stapler validate`. Signing/notarization secrets are injected only in tag release jobs and never committed; missing secrets fail tag jobs.
- Add macOS jobs to the verification workflow using GitHub-hosted macOS arm64 and x64 runners, install gettext/OpenSpec as needed, run platform-neutral checks and E2E directly without Xvfb, and guard Linux-only Debian packaging tests with explicit platform conditions. Keep `scripts/verify.sh` as the Linux development gate and document the cross-platform CI matrix.
- Run the unsigned/ad-hoc macOS jobs on push, pull request, and manual `workflow_dispatch`, and upload the resulting arm64/x64 ZIPs, checksums, and validation logs via `actions/upload-artifact`. This gives contributors on Ubuntu real platform artifacts to inspect from an Actions run without creating a tag; signed tag publication remains a separate fail-closed path.
- Validate installer logic on Ubuntu with fake `curl`/`uname`/`shasum`/`codesign`/`spctl`/`stapler` shims and fixture release files, and validate the real installer/update path on macOS CI against a local release fixture or GitHub-style download server; this keeps local Ubuntu useful without pretending it can launch macOS binaries.

```mermaid
classDiagram
  class MacHostAdapter {
    +rendererUrl()
    +openFileQueue()
    +resolveLocaleFromElectron()
    +platformPaths()
  }
  class AppBundleStager {
    +stage(electronApp, config, output)
    +writeInfoPlist()
    +bundleResourcesAndLocales()
    +addMcpLauncher()
  }
  class NativeMacFinalizer {
    +signApp()
    +notarizeAndStaple()
    +verifySignature()
    +createZip()
  }
  class MacInstallScript {
    +detectArch()
    +downloadRelease()
    +verifyChecksumAndSignature()
    +installOrUpdateApp()
    +managePath()
  }
  class MacFixtureTests {
    +fixtureElectronApp()
    +inspectStagedBundle()
    +fakeNativeTools()
    +fakeDownloadShims()
  }
  class MacReleaseWorkflow {
    +matrixArm64X64()
    +unsignedCiSmoke()
    +uploadDryRunArtifacts()
    +signedTagRelease()
    +publishZipAssets()
  }
  MacHostAdapter --> AppBundleStager : app runtime inputs
  AppBundleStager --> NativeMacFinalizer : staged app
  MacInstallScript --> MacReleaseWorkflow : downloads ZIP assets
  MacFixtureTests --> AppBundleStager : Ubuntu verification
  MacFixtureTests --> MacInstallScript : Ubuntu stub verification
  MacReleaseWorkflow --> NativeMacFinalizer : signed tag path
```

The design follows **SOLID** by separating Electron host behavior, bundle staging, native signing/notarization, bash installation, and CI publication; **DRY** by reusing the locale/icon/resource assets, platform path adapters, and installer checksum/update conventions; and **KISS** by distributing signed ZIPs from GitHub with a Bash installer instead of store packaging or a DMG pipeline.

## Risks / Trade-offs

- [Contributors have no macOS host] -> Test staging, installer failure paths, and all injected platform rules on Ubuntu; use fake tool/download runners; require macOS CI host jobs for final binary, signing, notarization, install, and launch evidence.
- [Apple signing/notarization credentials are unavailable in the repository] -> Run unsigned/ad-hoc verification on every PR/main job, fail closed on tag releases without secrets, and document secret names and manual verification in the release checklist.
- [macOS direct download still triggers Gatekeeper for unsigned builds] -> Sign with Developer ID and notarize/staple official tags, verify before publication, and document that unsigned developer builds are not official releases.
- [Bash installer depends on macOS tools such as `codesign`, `spctl`, `stapler`, `ditto`, and `shasum`] -> Detect required tools with clear diagnostics, allow test injection via `PATH` shims on Ubuntu, and exercise the real commands on macOS CI.
- [Existing tests contain Linux-only shell/dpkg assumptions] -> Split platform-neutral tests from Linux packaging tests with explicit guards, prove the Linux gate remains green, and document which suites run on each runner.
