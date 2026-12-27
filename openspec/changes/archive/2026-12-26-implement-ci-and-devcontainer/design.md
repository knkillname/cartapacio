# Design

## Context

Release packaging scripts and installer now exist; CI metadata validation must read package.json (not Cargo), workflows need Node 24/Electron runtime libs/OpenSpec/gettext/dpkg/Xvfb, and release publication must fail before creating a release unless every expected asset/checksum validates.

## Decisions

- `check-release-metadata.sh` validates semver from package.json, optional `v*` tag equality, CHANGELOG dated section regex, and both `[Unreleased]:` and `[version]:` comparison links; errors exit non-zero.
- `verify.yml` triggers push/pull_request/workflow_call/workflow_dispatch on ubuntu-26.04, sets up Node 24, installs OpenSpec/gettext/dpkg-dev/fakeroot/Xvfb/Electron runtime libs/fonts, `npm ci`, runs `scripts/verify.sh`, and conditionally runs Playwright under xvfb. `release.yml` reuses verify, runs metadata, matrix builds on ubuntu-26.04 (`x86_64`) and ubuntu-26.04-arm (`aarch64`), compiles locale `.mo` assets from po/LINGUAS, validates checksums/dpkg metadata/contents/locale presence, uploads artifacts; publish job downloads merged artifacts, re-validates complete set for both arches/debs/locales, then creates/uploads GitHub release with gh. Devcontainer uses Ubuntu 26.04 base + Node 24/github-cli features and apt tooling/libs.
- Tests parse workflows/devcontainer with YAML/JSON and exercise metadata script valid/invalid temp fixtures.

## Diagram

```mermaid
classDiagram
    class VerifyWorkflow {
      +push()
      +pull_request()
      +workflow_call()
    }
    class ReleaseWorkflow {
      +metadata()
      +buildMatrix()
      +publish()
    }
    class MetadataScript {
      +packageVersion()
      +tagGuard()
      +changelogGuard()
    }
    class Devcontainer
    VerifyWorkflow --> MetadataScript : release metadata/build
    ReleaseWorkflow --> VerifyWorkflow
    ReleaseWorkflow --> MetadataScript
```

Shared verification and metadata checks stay single-source; release publication is a final gate over downloaded artifacts (SRP/DRY/KISS).

## Risks

- Release workflow YAML expressions and shell checks must remain syntactically valid and safe under `set -euo pipefail`; tests parse YAML and shell syntax, and publish validates every file before gh release creation.
- Container/CI Electron displays differ; Playwright smoke step is conditional on configuration and uses xvfb; devcontainer includes all tooling needed for fixture packaging tests and typecheck/tests.
