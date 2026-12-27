# Proposal

## Why

The feature-registry and release specifications still describe Rust compile-time traits, Cargo version metadata, GTK runtime dependencies, and a single-binary release layout. The rewrite uses a static TypeScript feature registry compiled into the application bundle, Electron packaging with a launcher and app bundle, and `package.json` as the version source.

## What Changes

- Clarify `markdown-capabilities` and `shell-plugins` as internal first-party static TypeScript registries bundled with the app; no third-party plugin runtime, dynamic loading, or separate ABI.
- Adapt `release-installer` and `debian-packaging` to Electron release bundles: tarball and `.deb` include a launcher plus Electron app bundle, localized desktop/icon/catalogs, runtime dependency calculation, sandbox handling, and source-only PO catalogs.
- Adapt `release-readiness` verification and release metadata to Node/npm/Vitest/Playwright/TypeScript/OpenSpec/i18n/packaging tools and `package.json` version/changelog guards, retaining the reusable strict gate and Ubuntu 26.04 architecture matrix.

## Capabilities

### Modified Capabilities

- `markdown-capabilities`
- `shell-plugins`
- `release-installer`
- `debian-packaging`
- `release-readiness`

## Impact

Affects contributor extension points and release automation. Runtime user features and on-disk note formats stay unchanged. macOS remains an Electron development target; Linux release assets remain the initial release contract.
