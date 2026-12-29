# Design

## Context

`package.json` and `package-lock.json` already declare version `1.0.0`, while the newest published GitHub Release is `v0.3.0`. Several 1.0 features were recorded under `[Unreleased]`, and the existing `## [1.0.0] - 2026-12-19` section predates them. The release workflow validates metadata against `check-release-metadata.sh` and publishes only after the reusable verification workflow, Linux package builds, macOS packaging, and Windows packaging succeed. The repository has no configured macOS or Windows signing secrets, and this personal project does not intend to buy certificates.

## Decisions

- Keep `package.json`/`package-lock.json` at `1.0.0` and produce one dated `## [1.0.0] - 2026-12-29` section, leaving an empty `[Unreleased]` section with valid categories and comparison links.
- Keep the changelog user-facing: describe features, platform downloads, breaking installer URLs, and fixes without script paths, internal file names, or test implementation details.
- Use macOS ad-hoc signing through the existing finalizer and unsigned Windows packaging through the existing finalizer; optional Developer ID/Authenticode finalizer modes remain available for the future but are not required by the official release workflow.
- Verify what remains meaningful for unsigned personal builds: SHA-256 checksums, archive layout, macOS ad-hoc `codesign` validation, installer/update/repair behavior, and packaged app smokes. Remove only Gatekeeper/notarization and Authenticode requirements from installers, workflow, specs, and tests.
- Disclose the trade-off in installer output, README/installation docs, release notes, and checklist: macOS users may need **System Settings → Privacy & Security → Open Anyway** or `xattr -dr com.apple.quarantine`; Windows users may need **More info → Run anyway** for an unknown-publisher/SmartScreen warning.
- Generate release notes from the `CHANGELOG.md` version section and append the build-verification warning so users see the same user-facing notes as the repository.
- Leave unrelated local edits to `docs/cartapacio.toml` out of the release commit.

```mermaid
flowchart LR
  Prep[User-facing changelog + unsigned policy] --> Build[Release workflow]
  Build --> Mac[macOS ad-hoc ZIP + SHA-256]
  Build --> Win[Windows unsigned ZIP + SHA-256]
  Build --> Linux[Linux tarball/deb/rpm + locale]
  Mac --> Verify[Checksum, archive, codesign, installer smoke]
  Win --> Verify
  Linux --> Verify
  Verify --> Notes[Changelog + Gatekeeper/SmartScreen warning]
  Notes --> Publish[GitHub Release v1.0.0]
```

KISS: reuse the existing finalizers in `adhoc`/`unsigned` modes instead of adding new packaging paths. DRY: one warning in installers, docs, and generated release notes; one verification workflow gate. SOLID: the release workflow keeps packaging concerns in platform finalizers and installer checks in platform scripts.

## Risks / Trade-offs

- [Unsigned Windows and non-notarized macOS builds trigger OS warnings] → Document exact approval steps in installer output, README, installation guide, manual verification, and generated release notes; verify checksums remain enforced.
- [Users cannot cryptographically verify publisher identity] → GitHub Release assets plus SHA-256 checksums are the trust anchor for this personal project; the release notes explicitly disclose unsigned/ad-hoc status.
- [Tests could still encode old signing requirements] → Update specs, coverage mappings, workflow contracts, installer tests, docs, and run full verification/E2E/scenario coverage before tagging.
