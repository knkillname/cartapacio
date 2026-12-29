---
mime: application/x-cartapacio-note
title: Development
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T19:45:00+00:00
tags:
  - documentation
  - development
---

# Development

Cartapacio is a personal desktop wiki implemented as one TypeScript codebase with an isomorphic core under `src/core/`, an Electron host under `src/electron/`, and a Vue 3 renderer under `src/renderer/`. UI-independent document, notebook, link, task, search, config, theme, i18n, and feature-registry logic lives in the core; the Electron host owns filesystem, watcher, IPC, security, and platform adapters; Vue owns the GNOME HIG / Adwaita-inspired interface.

## Repository layout

- `src/core/` — pure TypeScript modules with zero `node:*`, Electron, Vue, or DOM imports: markdown/note/source parsing, notebook scanning and management, links, tasks, search, properties, resources, themes, i18n, config, features, storage models, and portable port interfaces.
- `src/electron/main/` — Electron main-process host: Node `StorageAdapter`, ZIP codec and live-editing `ZipStorageAdapter` (Zip64, grouped atomic commits, sidecar writer lock, fingerprint conflicts, reserved Trash area), folder/ZIP workspace storage factory, platform paths, watchers (directory and archive file polling), lifecycle, security/CSP/network guard, asset protocol, temporary archive asset extraction, typed IPC router and handlers, notebook service, notebook-local Trash/migration/retention coordinator, recovery store, and trusted utility-process/worker-thread job runner.
- `src/electron/preload/` — minimal typed context-bridge exposing `window.cartapacio.request`, cancellation, and host events.
- `src/renderer/src/` — sandboxed Vue 3 + Pinia application: components, stores, CodeMirror 6 editor integration, Read-view rendering (including bundled KaTeX and the offline Mermaid SVG renderer), i18n runtime, and CSS design tokens/styles.
- `tests/` — Vitest unit, contract, component, Electron host, packaging, docs-notebook, and platform-spike suites. Playwright Electron E2E tests run separately with `npm run test:e2e` when configured.
- `docs/` — this Cartapacio documentation notebook, validated by `tests/docs.test.ts`.
- `packaging/` and `install/` — Linux desktop/AppArmor/fuses/RPM templates, macOS `Info.plist`/entitlements templates, and the public platform release installers (`install/install-linux.sh`, `install/install-macos.sh`, `install/install-windows.ps1`). `scripts/` is organized by domain: `scripts/verify/` (strict verification gates and static checks), `scripts/coverage/` (scenario coverage command and modules), `scripts/i18n/` (gettext tooling), `scripts/release/` (`linux/`, `macos/`, `windows/`, shared `smoke/`, and release metadata), and `scripts/lib/` (shared tooling runtime). Together they cover deterministic tarball/`.deb`/`.rpm` and macOS `.app`/ZIP plus Windows portable ZIP packaging, strict verification gates, gettext tooling, and release metadata checks.

## Running and building

Use Node.js 22+ (Node 24 in CI) and install dependencies with `npm ci`. Electron is a dev dependency and is downloaded by its install script; the repository does not commit Electron binaries. Run the development application with `npm run dev`, build production main/preload/renderer output with `npm run build`, and run the strict verification gate with `bash scripts/verify/verify.sh`. The platform-neutral gate (`bash scripts/verify/verify-platform.sh`) runs the same formatting, lint, typecheck, limits, Vitest, build, TypeDoc, OpenSpec, scenario-link, and i18n checks on macOS and Windows CI runners; run it locally on Ubuntu when validating cross-platform guards. Packaging is documented in [Installation](installation.md) and [Verification](development/verification.md).

The core is deliberately portable: Electron adapters implement the ports in `src/core/ports/`, and the Vue renderer imports pure core modules directly for theme, i18n, markdown, search, and model logic while privileged operations go through typed preload IPC. There is no Rust backend, no third-party plugin runtime, no local HTTP loopback server, and no network fetching for content or assets.

## Platform and degraded-support notes

- **Ubuntu 26.04 (primary release target):** full XDG storage roots, Electron sandbox/AppArmor or setuid `chrome-sandbox` handling (including the user-local installer's per-user AppArmor profile when Ubuntu restricts unprivileged user namespaces), native folder chooser/opener, file watcher, and packaged `.deb`/RPM/tarball releases with complete locale catalogs. RPM packages are built from the same staged Electron tree and validated for real install, launch, reinstall, and removal in a Fedora 43 CI container; Ubuntu 26.04 covers structural `rpmbuild`/`rpm` fixture tests, and no local Fedora machine is required.
- **macOS (direct GitHub download target):** runs the same Electron + Vue + TypeScript codebase, loads the renderer through a valid `pathToFileURL` URL, accepts Finder `open-file` notebook folders before and after readiness, maps app storage through Electron `app.getPath` roots instead of XDG, resolves locale from Electron/macOS preferred languages when environment variables are absent, and runs no Linux `gsettings` subprocess. Release builds stage `Cartapacio.app` with `scripts/release/macos/package-macos.ts`, finalize ad-hoc signing and checksummed ZIP creation with `scripts/release/macos/finalize-macos.ts`, and install/update from GitHub Releases with `install/install-macos.sh`; official personal-project releases are ad-hoc signed and not notarized, with no signing secrets required. There is no Mac App Store, DMG, or other store channel. Ubuntu 26.04 runs deterministic fixture staging, fake-tool finalizer, installer stub, and workflow-contract tests; real macOS bundling, E2E, ad-hoc packaging, installer smoke, and ad-hoc tag packaging run on GitHub-hosted `macos-15`/`macos-15-intel` runners rather than a local Mac.
- **Windows (direct GitHub download target):** runs the same Electron + Vue + TypeScript codebase with `pathToFileURL` renderer loading, Electron/Windows locale and `nativeTheme` inputs, app userData/cache roots, validated CLI/second-instance folder opening, recursive watcher parity, and the same IPC/sandbox/opener/asset/network boundaries. `NodeStorageAdapter` is capability-aware for Windows directory fsync, hard-link fallback, case-insensitive collisions, and symlink/junction containment. Release builds stage `Cartapacio-win32-x64` with `scripts/release/windows/package-windows.ts`, finalize the unsigned deterministic ZIP through `scripts/release/windows/finalize-windows.ts`, and distribute `Cartapacio-<version>-win32-x64.zip` with `install/install-windows.ps1` (Start Menu/optional Desktop shortcuts, HKCU Explorer folder context menu, update/repair, uninstall, and user-data preservation); official personal-project releases are unsigned and require no signing secrets, with documented SmartScreen guidance. There is no Microsoft Store, MSIX, or NSIS channel. Ubuntu 26.04 runs fixture staging, deterministic ZIP, optional fake-`signtool` mode, injected filesystem, and static installer/smoke contract tests; real Windows filesystem, packaged launch, and PowerShell install/update/uninstall smoke run on the GitHub-hosted `windows-2025` runner.
- **Browser and Android (future degraded adapters, post-1.0):** conditional OpenSpec changes are required before implementation. Browser File System Access + IndexedDB + `matchMedia` + polling and Android Capacitor/SAF can use the same core ports, but cannot promise POSIX atomic rename, fsync, permission-bit preservation, symlink semantics, or reliable background watchers. The UI negotiates capability flags and must surface those degraded guarantees instead of silently relaxing storage safety.

## Contributor guides

- [Release Checklist](development/release-checklist.md) — ordered human and automated checks before tagging a release.
- [Verification](development/verification.md) — strict formatting, lint, typecheck, tests, build, documentation, OpenSpec, and packaging checks.
- [API Documentation](development/api-documentation.md) — TSDoc comments, TypeDoc checks, and examples.
- [Manual UI Verification](development/manual-ui-verification.md) — host desktop checks.
- [Internationalization](development/internationalization.md) — gettext/JSON catalogs, supported languages, and source-only rules.
- [Translation Glossary](development/translation-glossary.md) — canonical product terms and translations.
- [Locale Verification](development/locale-verification.md) — per-locale release checks.
- [Adding a Markdown Capability](development/adding-a-markdown-capability.md) — extending the internal capability registry.
- [Adding a Shell Plugin](development/adding-a-shell-plugin.md) — extending the internal feature registry.
- [Platform Spikes and ADRs](development/platform-spikes.md) — architecture decisions for adapters, security, concurrency, indexing, and portability.
- [OpenSpec Workflow](development/openspec-workflow.md) — proposals, specs, tasks, and validation.
- [Spec Parity Audit](development/spec-parity.md) — OS-44 requirement/scenario evidence matrix and manual/platform limitations.
- [Scenario Coverage](development/scenario-coverage.md) — manifest, test evidence links, coverage percentage, threshold/ratchet policy, and runner reports.
- [MCP Server and OpenMCP](development/mcp-server.md) — local stdio MCP server, tools/resources/prompts, authorized folder and `.zip` roots with cooperative locking, and OpenMCP 1.0.0 description.

See [Note Format](note-format.md) for the file format, [Installation](installation.md) for prerequisites, and [Collaborating](collaborating.md) for contribution expectations.

Back to the [Cartapacio Documentation](home.md).
