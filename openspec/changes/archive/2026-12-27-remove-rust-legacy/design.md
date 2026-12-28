# Design

## Context

See `proposal.md`. The implementation is a single TypeScript codebase targeting Ubuntu 26.04 with Electron 45. Electron links GTK 3, NSS, GBM, and related runtime libraries, not `libgtk-4-1` or `libadwaita-1-0`. The installer and specs still describe the former Rust/GTK4 application, and one-off migration assets remain in the tree.

## Goals / Non-Goals

**Goals:**

- Remove current Rust/GTK4/libadwaita terminology, dead runtime dependency handling, and obsolete migration assets.
- Keep golden notebook/XDG format fixtures, archived historical changes, and changelog history intact.
- Maintain verification, release packaging, localization, and scenario coverage integrity after removal.

**Non-Goals:**

- Removing supported `rust` syntax highlighting in code blocks.
- Rewriting historical `openspec/changes/archive/` records or `CHANGELOG.md` release history.
- Changing notebook/XDG file formats or installer release layout beyond the removed dependency check.

## Decisions

### Remove dead GTK4/libadwaita dependency handling end-to-end

`ldd` on the bundled Electron binary confirms GTK 3 linkage and no GTK 4/libadwaita linkage. Delete the runtime library check, `--no-install-deps` parser branch/help line, install messages, translation catalog entries, docs, CI/devcontainer packages, and test expectations. Declare `libgtk-3-0t64` alongside the other declared Electron runtime packages in `scripts/build-deb.sh`; keep `dpkg-shlibdeps` merging for real binaries. Alternative: keep the check as harmless compatibility code — rejected because it prompts `apt-get` to install packages the application never loads and misleads users.

### Rewrite stale vocabulary without changing behavior

Keep the existing TypeScript-oriented requirement bodies and scenario intent, but rename Rust-era headers/scenarios (`Crate` → `Source`, `Doctests` → `Examples`, `Rustdoc` → `TypeDoc`, `Rust source file line limit` → `Source file line limit`) and update GTK/GTK4 references to Electron/Vue/TypeScript terms. Remove the release-installer automatic-dependency requirement and its four scenarios because the behavior is deleted. Update the main-spec Purpose text directly for existing capabilities. Alternatives: leave legacy names while only editing bodies — rejected because the requirement headers and coverage tuples remain misleading.

### Keep compatibility data, delete migration-only artifacts

Delete `tests/fixtures/rust-test-inventory.json` and `scripts/capture-fixtures.mjs`, which exist only to inventory/copy the former Rust tree. Keep golden note/config/storage/recovery/trash fixtures because they verify compatibility of persisted formats. Update the sample fixture note text to the current stack. Alternatives: delete all fixtures — rejected because format-compatibility tests depend on them.

```mermaid
classDiagram
  class Installer {
    +parseOptions()
    +downloadAndVerify()
    +installAtomically()
  }
  class PackageBuilder {
    +mergeDepends()
    +buildDebianPackage()
  }
  class SpecContract {
    +removeLegacyRequirement()
    +renameRequirement()
    +rewriteTerminology()
  }
  class ScenarioManifest {
    +syncRemovedScenarios()
    +updateBaseline()
  }
  Installer --> PackageBuilder : shared runtime dependencies
  SpecContract --> ScenarioManifest : scenario tuples
  PackageBuilder --> ScenarioManifest : packaging evidence
```

The flow applies SRP by separating option/download/install concerns from packaging and spec tooling; DRY by keeping one authoritative runtime dependency list in `scripts/build-deb.sh` and one manifest for scenario coverage; and KISS by deleting dead code rather than adding compatibility shims.

## Risks / Trade-offs

- [Removing GTK4/libadwaita packages could hide a transitive runtime need on a different Ubuntu image] → Electron's dynamic dependencies and declared GTK3/NSS/GBM/X11/AT-SPI packages cover the runtime; release verification tests assert the declared dependency list and desktop launch remains an Ubuntu 26.04 release check.
- [Renaming requirement/scenario tuples invalidates coverage links] → Only uncovered legacy scenarios or explicitly updated manifest entries are affected; run `npm run check:scenarios:links` and full report-backed coverage after spec sync.
- [Translation catalog drift after removing installer strings] → Update `.pot` and all shipped `.po` catalogs, remove obsolete runtime messages, and run `scripts/i18n.sh check` plus the translation test suite.
- [Deleting the capture script removes fixture regeneration instructions] → The committed fixtures remain covered by tests and historical archive records preserve provenance; the script depended on an external Rust backup absent from CI.

## Migration Plan

1. Update specs and scenario coverage manifest; remove dead installer/package/CI/devcontainer dependency handling and migration-only files.
2. Update tests, docs, translation catalogs, and references.
3. Run strict verification, scenario coverage, and archive this change; no user data migration is required.
