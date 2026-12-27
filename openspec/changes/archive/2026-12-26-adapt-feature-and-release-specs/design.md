# Design

## Context

Cartapacio has no third-party plugins today; capabilities and shell plugins are first-party modules with descriptors, availability, defaults, and overrides. The release pipeline must package an Electron runtime on Ubuntu 26.04 for x86_64 and aarch64 while keeping checksum-verified user-local installation and `.deb` packages.

## Decisions

- Static registries live in `src/core/features` as TypeScript arrays; descriptors are validated at test time (kebab-case, unique, metadata, availability reason). They are bundled, never runtime-loaded.
- Release staging builds an Electron unpacked app (`@electron/packager` + fuses), a launcher script, localized desktop entry, icon, license, and compiled `.mo` catalogs. The tarball installs under `<prefix>/lib/cartapacio` with launcher `<prefix>/bin/cartapacio`; `.deb` uses `/usr/lib/cartapacio` and `/usr/bin/cartapacio`.
- `.deb` dependencies are computed with `dpkg-shlibdeps` plus explicit Electron runtime package names; sandbox requirements on Ubuntu 26.04 are handled by an AppArmor profile/setuid helper documented and tested in packaging.
- CI runs `scripts/verify.sh` (npm/Node toolchain) on Ubuntu 26.04 and passes before tag release; version and changelog metadata are validated from `package.json` and `CHANGELOG.md`.

## Diagram

```mermaid
classDiagram
    class FeatureRegistry {
      +capabilities()
      +plugins()
      +validate()
      +resolve(overrides)
    }
    class Capability {
      <<interface>>
      +descriptor()
      +contributions()
    }
    class ShellPlugin {
      <<interface>>
      +descriptor()
    }
    class ReleasePipeline {
      +verify()
      +packageTar()
      +packageDeb()
      +publish()
    }
    FeatureRegistry --> Capability
    FeatureRegistry --> ShellPlugin
    ReleasePipeline --> FeatureRegistry : gates release
```

Registries are static and isolated from platform code; the release pipeline consumes the same verified build artifacts for tarballs and packages (SOLID/DRY/KISS).

## Risks

- Electron bundle size and sandbox policy on Ubuntu 26.04: validate in Phase 0 spike and packaging tests; document fallback hooks.
- arm64 runner availability: matrix uses Ubuntu 26.04 arm runners or documented equivalent.
