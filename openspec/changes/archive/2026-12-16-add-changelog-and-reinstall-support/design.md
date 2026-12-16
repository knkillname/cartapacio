# Design

## Context

Cartapacio has tagged releases `v0.1.0` and `v0.1.1` without a changelog. The installer already detects existing artifacts and rewrites all three installed files atomically without comparing versions, but the contract and documentation only describe updates and do not explicitly require same-version reinstallation. A damaged local installation can contain the current version while still needing repair.

## Goals / Non-Goals

**Goals:**

- Provide a Keep a Changelog compliant `CHANGELOG.md` covering published releases and ongoing changes.
- Make same-version reinstallation an explicit installer guarantee and document that rerunning the command repairs damaged or incomplete installations.
- Keep the installer's single verified download and atomic replacement path for installs, updates, and reinstalls.

**Non-Goals:**

- No automatic version comparison or skipping logic in the installer.
- No installed-version manifest or release JSON API.
- No automated changelog generation from commit history or release workflow changes.
- No changes to the Rust application or release archive format.

## Decisions

### 1. Maintain a Keep a Changelog file with manual release sections

`CHANGELOG.md` follows the Keep a Changelog 1.1.0 structure: title, introduction, `Unreleased` section at the top, dated version sections in reverse chronological order, categorized change groups, and reference links for the repository tags. `0.1.1` records the changes delivered after `v0.1.0`, while `0.1.0` summarizes the initial release feature set. Semantic Versioning is referenced as the versioning policy.

### 2. Never gate replacement on version equality

The installer has no version check; every successful verification proceeds to replace the binary, desktop entry, and icon using temporary files and atomic renames. This already handles same-version reinstallation and repairs missing or corrupted artifacts. The implementation adds an explicit invariant comment, and the specification and README state that the command updates or reinstalls regardless of whether the requested release matches the installed version.

### 3. Preserve failure safety and user data

All replacement still occurs only after runtime dependency checks, download, checksum verification, and archive validation. Failure before replacement leaves existing files untouched, and temporary files are removed on exit. Notebooks, preferences, state, and shell configuration remain outside the replaced paths and are not modified by a reinstall.

## Architecture

```mermaid
classDiagram
  class Installer {
    +parseOptions()
    +ensureRuntimeLibraries()
    +downloadAndVerify()
    +replaceInstalledFiles()
    +reportResult()
  }
  class InstalledArtifacts {
    +binary
    +desktopEntry
    +icon
  }
  class Changelog {
    +unreleasedSection
    +releaseSections()
    +comparisonLinks()
  }

  Installer --> InstalledArtifacts : always replaces on success
  Changelog --> Installer : documents release behavior
```

The installer keeps one replacement flow regardless of version match (single responsibility, KISS), the changelog is the single human-readable release history referenced by the README (DRY), and no version comparison logic is introduced that could accidentally skip repair (SOLID).

## Risks / Trade-offs

- **Changelog maintenance** -> Contributors update `[Unreleased]` with each change; release sections are renamed when a version is tagged.
- **Downgrade or same-version reinstall** -> The installer performs the requested replacement without prompts; this is intentional for a non-interactive repair path.
- **Changelog scope** -> Summaries describe notable user-facing changes rather than every commit, matching Keep a Changelog guidance.

## Refactoring

Review the changelog and installer comments after implementation to avoid duplicated rationale between `README.md` and the specification, then run the strict verification commands and the same-version reinstall smoke test.
