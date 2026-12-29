# Design

## Context

Electron 45's package lazily downloads its runtime binary when `require('electron')` is first evaluated. On a fresh GitHub runner, that can emit `Downloading Electron binary...` before the path on stdout and leaves the binary absent until first use. Separately, the Debian shlibs integration test copies `/bin/true` to stand in for the packaged Electron binary; its ELF/dynamic-link characteristics are host-image dependent, while the `dpkg-shlibdeps` code under test only needs a real dynamically linked ELF and libc6.

## Goals / Non-Goals

**Goals:**

- Make the two failing tests deterministic on both local Ubuntu and clean GitHub Ubuntu 26.04 runners.
- Ensure CI jobs that need Electron (verify/E2E and release packaging) explicitly download the Electron runtime after `npm ci`.
- Preserve the existing `dpkg-shlibdeps` merge behavior and test intent.

**Non-Goals:**

- Changing application runtime code, package formats, or user-facing behavior.
- Changing the Electron package version or adding a lifecycle postinstall hook to user installs.

## Decisions

- Parse the last non-empty line from the `require('electron')` probe output so lazy download messages do not corrupt the path assertion; add explicit `node -e "require('electron')"` steps after `npm ci` in verify and release build workflows.
- Use `process.execPath` (Node) for the dynamic ELF fixture in the shlibs test; it is guaranteed to be a dynamically linked ELF on Linux and links libc6.
- Append `--ignore-missing-info` to the `dpkg-shlibdeps` invocation in `scripts/build-deb.sh` so partial dependency metadata still yields known dependencies instead of an empty result on environments with missing symbol files; keep the existing `merge_depends` behavior.

```mermaid
classDiagram
  class CIWorkflow {
    +npmCi()
    +installElectronBinary()
    +verify()
    +e2e()
    +packageRelease()
  }
  class ElectronProbeTest {
    +parseLastStdoutLine()
    +assertExecutableExists()
  }
  class DebShlibsIntegration {
    +useProcessExecPathFixture()
    +ignoreMissingShlibInfo()
    +mergeBaseAndComputedDepends()
  }
  CIWorkflow --> ElectronProbeTest : deterministic binary
  CIWorkflow --> DebShlibsIntegration : deterministic ELF fixture
```

The design follows **SOLID** by isolating CI environment setup from application logic and tests; **DRY** by reusing the same explicit Electron bootstrap in workflows; and **KISS** by using the running Node executable and stdout-line parsing rather than adding environment-specific binaries or scripts.

## Risks / Trade-offs

- [Lazy Electron download adds CI time] → It downloads once per job and is required for E2E/packaging; release builds already require the runtime.
- [Node binary links additional libraries whose symbols may be missing on minimal runners] → `--ignore-missing-info` keeps known dependencies such as libc6 while preserving merge behavior.
- [Workflow changes might not be tested in local CI] → Keep workflow contract assertions aligned and verify both YAML files plus full local verification.
