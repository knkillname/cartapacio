# Design

## Context

`install.sh` already downloads a release archive, verifies its SHA-256 checksum, and atomically replaces `<prefix>/bin/cartapacio`, the desktop entry, and the icon. Those steps make rerunning the command safe, but the installer does not recognize an existing installation, always reports a fresh install, and does not document update behavior. User notebooks, preferences, and window state live outside the installation prefix and must never be touched by an update.

## Goals / Non-Goals

**Goals:**

- Recognize an existing Cartapacio installation under the selected prefix before writing application files.
- Reuse the existing verified download and atomic replacement flow for updates instead of duplicating an update code path.
- Report clearly whether Cartapacio was installed or updated, and document that rerunning the command updates an existing copy.
- Keep the existing installation intact when any pre-install step fails.

**Non-Goals:**

- No background auto-updater, version check API, or release notification inside the running application.
- No uninstall command, rollback history, or downgrade guard beyond installing the requested release.
- No migration of preferences, notebooks, or state; those files are shared across versions and remain untouched.
- No changes to the release archive format or workflow.

## Decisions

### 1. Detect an existing installation from installed application artifacts

Before creating temporary replacement files or moving anything into place, the installer checks whether any installed artifact already exists at the target binary, desktop entry, or icon path under the canonical prefix. Presence of any of them marks the run as an update. This avoids an extra version marker file, keeps the installation layout unchanged, and still recognizes partially installed previous copies.

### 2. Share one atomic installation path and vary only status messages

The installer keeps a single file-replacement flow for both fresh installs and updates: write temporary files in the target directories and rename them into place, then refresh desktop and icon caches. Only the status messages and final summary depend on whether an existing installation was detected. This avoids divergence between install and update behavior and keeps the desktop entry's absolute `Exec` rewrite identical in both cases.

### 3. Preserve user data and failure safety

All destructive writes still happen after runtime dependency checks, download, checksum verification, and archive validation. Atomic renames replace a running binary without truncating it. The installer only writes under the selected prefix plus the already idempotent PATH block in the shell rc file, so notebooks, preferences, window state, and existing configuration remain untouched. Temporary files are removed if the installer exits early.

## Architecture

```mermaid
classDiagram
  class Installer {
    +parseOptions()
    +ensureRuntimeLibraries()
    +downloadAndVerify()
    +detectExistingInstallation()
    +installFiles(updating)
    +reportResult(updating)
  }
  class PrefixLayout {
    +binaryPath
    +desktopPath
    +iconPath
  }
  class AtomicTarget {
    +writeTemporary()
    +renameIntoPlace()
  }
  class ShellPathConfig {
    +addGuardedBlockOnce()
  }

  Installer --> PrefixLayout : inspects targets
  Installer --> AtomicTarget : replaces app files
  Installer --> ShellPathConfig : preserves one PATH block
```

Detection, file replacement, and PATH configuration each have one responsibility (SOLID), the install and update flows share the same download, verification, and replacement logic (DRY), and the update mode is a boolean decision rather than a second installer (KISS).

## Risks / Trade-offs

- **Running instance during update** -> Atomic rename replaces the executable path without truncating the running process; the user restarts Cartapacio to use the new version.
- **Unrelated files in the prefix** -> Detection checks only Cartapacio's specific binary, desktop entry, and icon paths, so other files under the prefix are ignored and preserved.
- **Pinned older version** -> `--version` replaces the installed files with the requested release and reports an update; no downgrade prompt is needed for a non-interactive installer.
- **Interrupted copy** -> Temporary files carry process-specific names and cleanup removes them; existing targets are only replaced by completed `mv -f` operations.

## Refactoring

Review `install.sh` after implementation so path construction, existing-installation detection, temporary-file cleanup, and result messaging have single clear homes without changing the specified install or update behavior, then run the strict verification commands.
