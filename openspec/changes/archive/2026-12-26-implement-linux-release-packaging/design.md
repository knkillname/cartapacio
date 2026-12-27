# Design

## Context

Electron binary distribution is not present in node_modules in dev containers, and Debian/installer behavior must be fixture-testable. Existing install.sh already implements checksum, localized gettext downloads, PATH updates, dependency checks, and atomic artifact replacement; packaging needs an Electron bundle layout and release scripts.

## Decisions

- `package-release.sh` runs `npm run build` unless skipped, validates catalogs, compiles MO+JSON catalogs and localized desktop entry, copies Electron dist (override `CARTAPACIO_ELECTRON_DIST`) to `lib/cartapacio`, renames executable to `cartapacio`, mounts built `out/` at `resources/app/out` with minimal `package.json`, copies compiled locale JSON to `resources/locale` and `share/locale` plus MO under `<locale>/LC_MESSAGES`, writes a prefix/archive-aware launcher exporting `CARTAPACIO_LOCALEDIR` to `share/locale`, copies desktop/icon/LICENSE, creates deterministic tarball/checksum, and invokes `build-deb.sh`.
- `build-deb.sh` builds a root-owned Debian tree from the staged layout using control template placeholders (version, architecture, installed size, dependency list including GTK4/libadwaita/Electron libs), installs launcher/app bundle/desktop/icon/locales/docs/AppArmor profile, postinst sets `chrome-sandbox` setuid and reloads AppArmor, validates with `dpkg-deb --info`, and writes checksum. `packaging/electron-fuses.json` records hardened fuses.
- `install.sh` validates archive includes launcher/desktop/icon/`lib/cartapacio`, stages app bundle into `<prefix>/lib/.cartapacio-app.$$` then atomically swaps with backup rollback, installs launcher/desktop/icon/locale MOs with existing update/reinstall semantics and localized diagnostics; new bundle error message translated in all shipped catalogs. Fixture tests use fake Electron dist/out and local `file://` mirror plus fake ldconfig to verify generated artifacts and install/update without network/Electron binary. README/installation docs updated.

## Diagram

```mermaid
classDiagram
    class PackageRelease {
      +build()
      +stageElectron()
      +tarAndChecksum()
    }
    class BuildDeb {
      +control()
      +postinst()
      +dpkgBuild()
    }
    class Installer {
      +verifyChecksum()
      +swapBundle()
      +installLauncherAndLocales()
    }
    PackageRelease --> BuildDeb
    PackageRelease --> Installer : artifact layout
```

Release scripts own deterministic staging/checksums; Debian builder owns package metadata; installer owns atomic prefix layout and update preservation (SRP/DRY/KISS).

## Risks

- Missing Electron binaries in dev containers make package scripts fail clearly and require explicit `CARTAPACIO_ELECTRON_DIST`; tests exercise a stub dist, while CI/release provides real Electron.
- Atomic update failures must preserve existing bundle; installer stages then swaps with backup/rollback and tests run same-version reinstall/update.
