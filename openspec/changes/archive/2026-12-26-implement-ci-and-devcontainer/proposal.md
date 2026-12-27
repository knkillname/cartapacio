# Proposal

## Why

Releases and pull requests need one reproducible Ubuntu 26.04 verification/CI gate, tag release workflows gated on metadata and full cross-architecture packaging, and an updated devcontainer with Node/Electron/Playwright/gettext/dpkg tooling.

## What Changes

- Add `scripts/check-release-metadata.sh` reading package.json version, optional tag match, dated CHANGELOG section, and comparison links.
- Add `.github/workflows/verify.yml` (push/PR/reusable), `.github/workflows/release.yml` (verify+metadata gate, x86_64/aarch64 Electron tarball/deb/locale builds, artifact validation, publish validation), and update devcontainer Dockerfile/config for Ubuntu 26.04 Node/Electron/Xvfb/gettext/dpkg tooling.
- Add metadata/workflow/devcontainer tests and update release checklist/platform docs.

No spec-level behavior changes (implements CI/release-readiness tooling requirements).
