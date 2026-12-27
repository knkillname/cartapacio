# Tasks

## 1. Specification updates

- [x] 1.1 Update `markdown-capabilities` and `shell-plugins` delta requirements for internal TypeScript registries and no third-party runtime.
- [x] 1.2 Update `release-installer` and `debian-packaging` delta requirements for Electron launcher/app-bundle layouts, `package.json` version source, runtime dependencies, and sandbox/package assets.
- [x] 1.3 Update `release-readiness` delta requirements for Node/npm verification, release metadata from `package.json`, and strict quality gates.

## 2. Documentation update

- [x] 2.1 Record that detailed installation/release documentation updates are covered by change `update-documentation-notebook` (OS-43); no behavioral documentation change is required by this specification adaptation.

## 3. Refactor

- [x] 3.1 Review adapted requirements for consistency with packaging/CI design and verify with `openspec validate --all --strict`.
