# Design

## Context

After enabling all platform jobs, the verification run graph showed separate `deb`, `rpm`, `rpm-fedora`, and matrix `macos` jobs, making platform ownership unclear: Debian and RPM looked unrelated, and macOS was only a matrix group. Linux packaging already shares one `package-release.sh` pipeline and the Fedora validation consumes the RPM produced in the same job, so splitting them adds graph noise without architectural benefit.

## Goals / Non-Goals

**Goals:**

- Present four logical jobs named `Verify`, `Linux`, `Windows`, and `MacOS`.
- Keep all tests/builds active on every push/PR and preserve both Linux architectures, both macOS architectures, Fedora 43 runtime smoke, Debian/RPM artifacts, and Windows smoke.
- Keep existing artifact names for Debian/RPM/macOS/Windows dry runs and keep `package-release.sh` as the single Linux packaging pipeline.

**Non-Goals:**

- Removing architecture matrices from Linux/macOS (GitHub still displays them as matrix groups with the given job names; both architectures must build/smoke natively).
- Changing release workflow publication, package contents, or runtime behavior.

## Decisions

- Rename job IDs/names to `verify`/`Verify`, `linux`/`Linux`, `windows`/`Windows`, and `macos`/`MacOS`.
- Replace `deb`, `rpm`, and `rpm-fedora` with one `linux` job matrix (`ubuntu-26.04` x86_64/amd64/linux/amd64 and `ubuntu-26.04-arm` aarch64/arm64/linux/arm64). Each leg runs `package-release.sh --arch "${{ matrix.arch }}"`, validates tarball/deb/rpm, runs the Fedora 43 Docker RPM smoke directly on `dist`, and uploads `deb-dry-run-${{ matrix.arch }}` and `rpm-dry-run-${{ matrix.arch }}`.
- Keep macOS matrix arm64/x64 on `macos-15`/`macos-15-intel` under the `MacOS` job name and Windows single job named `Windows`.
- Update contract tests to assert the four keys/names, no `if` gates, unconditional E2E, Linux matrix legs and combined package/fedora/upload steps, and absence of separate deb/rpm/rpm-fedora jobs.

```mermaid
classDiagram
  class VerifyWorkflow {
    +Verify()
    +Linux()
    +Windows()
    +MacOS()
  }
  class Verify {
    +strict suite
    +E2E unconditional
    +coverage
  }
  class Linux {
    +matrix x86_64/aarch64
    +package-release.sh
    +validate tarball/deb/rpm
    +Fedora 43 Docker smoke
    +upload deb/rpm dry runs
  }
  class Windows {
    +portable ZIP + smoke
  }
  class MacOS {
    +matrix arm64/x64
    +ad-hoc ZIP + smoke
  }
  VerifyWorkflow --> Verify
  VerifyWorkflow --> Linux
  VerifyWorkflow --> Windows
  VerifyWorkflow --> MacOS
```

**SOLID**: each job owns one platform concern; **DRY**: one Linux packaging script and validation flow; **KISS**: fewer top-level jobs and no cross-job artifact download dependency for Fedora validation.

## Risks / Trade-offs

- [Linux Fedora validation runs in the same job after the build] → Slightly longer per-leg runtime but removes download/needs staging and guarantees validation consumes the freshly built RPM; both architectures remain covered.
- [GitHub still shows matrix groups for Linux/MacOS] → The job names are `Linux`/`MacOS` and each matrix leg remains visible in the sidebar; preserving native multi-arch runners is preferred over dropping architectures.
- [Existing tests/coverage evidence reference old job IDs] → Update contract tests/specs while keeping existing test titles/scenario names so coverage evidence remains valid.

## Migration Plan

1. Rewrite `.github/workflows/verify.yml` into four named jobs with unified Linux matrix.
2. Update workflow contract tests, sync deltas to `release-readiness` and `debian-packaging`, and update docs/changelog.
3. Run YAML parse, focused workflow tests, full strict verification, coverage, archive, and commit.
