# Design

## Context

`scripts/package-release.sh` already produces a complete, deterministic Linux staged tree containing the Electron runtime, built `resources/app`, launcher scripts, generated desktop entry, scalable icon, license, and compiled locale catalogs. `scripts/build-deb.sh` packages that tree for Ubuntu. See `proposal.md - Why` for the motivation to add RPM packages without changing the application.

## Goals / Non-Goals

**Goals:**

- Produce native RPM packages from the same staged release tree for `x86_64` and `aarch64`.
- Keep local development on Ubuntu 26.04 useful through fixture-based structural tests, while reserving real installation and launch validation for a Fedora CI environment.
- Preserve the existing Debian/tarball pipeline and application security boundary.

**Non-Goals:**

- Replacing Debian packaging, adding AppImage/Flatpak/Snap, publishing DNF/Zypper repositories or official store listings, or changing the Electron application code.
- Publishing separate RPM variants for every RPM distribution; the package targets current Fedora-compatible RPM distributions through standard soname dependencies.
- Testing Fedora on every developer workstation.

## Decisions

- Use `rpmbuild` from a dedicated `scripts/build-rpm.sh` instead of converting the `.deb` with `alien` or introducing `electron-builder`. The spec template is reusable, testable with fixture trees, and gives explicit control over layout, scriptlets, and dependency generation.
- Keep the shared staging in `package-release.sh` and pass `CARTAPACIO_RPM_STAGE`, `CARTAPACIO_RPM_VERSION`, `CARTAPACIO_RPM_ARCH`, and `CARTAPACIO_RPM_OUTPUT` to the RPM builder, mirroring the existing Debian builder's fixture hooks.
- Pack the application under `%{_libdir}/cartapacio` and generate a launcher path lookup that accepts both `../lib/cartapacio` and `../lib64/cartapacio`; this keeps the Debian `/usr/lib` layout unchanged while following Fedora's library-directory convention.
- Let `rpmbuild` auto-generate ELF `Requires` from the Electron binary and add only the explicit `nodejs` dependency for `cartapacio-mcp`. Package names such as `libgtk-3-0t64` are never copied into the RPM spec.
- Install only distribution-neutral assets and the sandbox permission scriptlet; Debian `md5sums` and the AppArmor profile remain Debian-only. Use RPM's own payload verification and checksum generation.
- Split validation into two layers: Ubuntu fixture tests run with the Ubuntu `rpm` tools (structural metadata, files, scripts, dependencies, extraction, checksums), and a Fedora container job performs `dnf` local installation, Xvfb launch, reinstall/upgrade, and uninstall preservation checks. This directly addresses a local Ubuntu-only workstation.
- Run native build/validation jobs on push, pull request, and manual `workflow_dispatch`, and upload the unsigned dry-run RPM and checksum through `actions/upload-artifact` so maintainers can download and inspect the actual package from an Actions run without creating a tag; tag releases reuse the same jobs and publish the verified assets.
- Publish architecture-qualified names `cartapacio-<version>-1.<arch>.rpm` and `.sha256` as direct GitHub Release downloads; do not publish a package repository, and reject publication if artifact validation fails.

```mermaid
classDiagram
  class ReleaseStage {
    +ElectronRuntime
    +ResourcesApp
    +Launcher
    +DesktopEntry
    +Icon
    +License
    +LocaleCatalogs
  }
  class RpmBuilder {
    +build(stage, version, arch, output)
    +scriptletPost()
    +writeChecksum()
  }
  class RpmSpecTemplate {
    +identity()
    +elfAutoRequires()
    +nodejsRequires()
    +systemLayout()
  }
  class UbuntuFixtureTests {
    +buildWithRpmbuild()
    +inspectWithRpmQuery()
    +extractPayload()
  }
  class FedoraValidationContainer {
    +dnfInstall()
    +xvfbLaunch()
    +reinstallAndRemove()
  }
  class ReleaseWorkflow {
    +buildMatrix()
    +validateAssets()
    +uploadDryRunArtifacts()
    +publishRelease()
  }
  ReleaseStage --> RpmBuilder : consumes
  RpmBuilder --> RpmSpecTemplate : renders
  UbuntuFixtureTests --> RpmBuilder : exercises on Ubuntu
  FedoraValidationContainer --> RpmBuilder : validates real host
  ReleaseWorkflow --> RpmBuilder : invokes
  ReleaseWorkflow --> FedoraValidationContainer : gates publication
```

The design follows **SOLID** by keeping staging, RPM assembly, validation, and publication separate; **DRY** by reusing the existing release stage, launcher assets, locale compilation, and checksum conventions; and **KISS** by using the native RPM tool with soname resolution rather than converting foreign package metadata.

## Risks / Trade-offs

- [Fedora validates only one RPM distribution while other RPM distributions differ] -> Use only soname-based automatic dependencies and portable standard paths, document the tested Fedora baseline, and keep the package free of Debian-specific assumptions.
- [Ubuntu cannot reproduce real Fedora installation locally] -> Require fixture structural tests in the Ubuntu gate and a Fedora container job in CI for install/launch/remove; document both layers in contributor guidance.
- [Electron's runtime library set can change between Electron upgrades] -> Let RPM auto-generate ELF dependencies from the packaged binary and assert the expected runtime dependencies in tests, updating a single spec/template rather than duplicating a hardcoded Debian package list.
- [The setuid sandbox scriptlet behaves differently under SELinux or a rootless environment] -> Apply only the minimal chmod fallback in `%post`, leave SELinux policy to the distribution, and verify the packaged launch path in the Fedora container.

## Open Questions

None blocking implementation; the exact Fedora container release tag can be updated with the CI image baseline during implementation.
