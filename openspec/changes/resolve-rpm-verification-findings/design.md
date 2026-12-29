# Design

## Context

The archived RPM verification report recorded one warning (Fedora runtime validation only observed on x86_64), one design-coherence suggestion (`%{_libdir}` vs the spec's fixed macro), one coverage-evidence suggestion (Fedora runtime job represented only through a workflow contract test), and the repository workflow lacked a written gate to resolve verification findings before archive. See `proposal.md - Why`.

## Goals / Non-Goals

**Goals:**

- Exercise the same Fedora 43 RPM lifecycle validation on both supported architectures in CI.
- Keep the RPM spec and archived design coherent while preserving identical `/usr/lib64` package layout.
- Make Fedora CI runtime evidence visible in the coverage manifest and docs.
- Codify and test the verify-before-archive policy.

**Non-Goals:**

- Changing application behavior, RPM names, filesystem layout, dependency resolution, or release asset names.
- Running arm64 verification on a developer's Ubuntu x86_64 workstation.

## Decisions

- Convert the `rpm` and `rpm-fedora` verification jobs into matrices with `runner`, `arch`, and Docker `platform` entries for `x86_64`/`linux/amd64` on `ubuntu-26.04` and `aarch64`/`linux/arm64` on `ubuntu-26.04-arm`. The Fedora job downloads the matching `rpm-dry-run-<arch>` artifact and validates that exact architecture inside the matching Fedora container.
- Keep `%global _libdir /usr/lib64` as an intentional explicit macro at the top of `cartapacio.spec` and use `%{_libdir}` throughout the spec. This satisfies the archived design decision and protects the layout regardless of the Ubuntu build host's macro defaults, while preserving the existing Fedora paths and tests.
- Add a `Fedora RPM container validation` section to `docs/development/verification.md` and attach a manual evidence entry to the existing Fedora runtime scenario in `openspec/coverage.yaml`; the scenario keeps its automated workflow-contract evidence and remains counted as automated coverage.
- Add the verification-before-archive rule to `AGENTS.md`, `docs/development/openspec-workflow.md`, and `openspec/config.yaml`, and assert those exact policy statements in the documentation scenario test.

```mermaid
classDiagram
  class VerificationWorkflow {
    +matrixX86AndArm()
    +buildRpm(arch)
    +uploadArtifact(arch)
    +validateFedora(arch, platform)
  }
  class RpmSpec {
    +explicitLibdir()
    +usesLibdirMacro()
    +samePayload()
  }
  class CoverageEvidence {
    +workflowContractTest()
    +manualVerificationSection()
  }
  class VerificationPolicy {
    +resolveAllFindingsBeforeArchive()
  }
  VerificationWorkflow --> RpmSpec : packages
  VerificationWorkflow --> CoverageEvidence : records runtime evidence
  VerificationPolicy --> VerificationWorkflow : gates archive
  VerificationPolicy --> CoverageEvidence : gates archive
```

The design follows **SOLID** by separating CI matrix orchestration, package spec conventions, evidence links, and workflow policy; **DRY** by reusing the existing RPM builder, Fedora smoke script, and documentation sections; and **KISS** by expressing the phase explicitly in the existing GitHub Actions and OpenSpec files.

## Risks / Trade-offs

- [Arm64 GitHub-hosted runner or Docker platform behavior may differ] -> The matrix mirrors the existing release workflow's `ubuntu-26.04-arm` runner and uses native `linux/arm64`; CI validates the actual path before archive.
- [Adding manual evidence could be confused with manual-only coverage] -> The Fedora scenario retains its passing Vitest workflow-contract link, so it stays automated covered; manual evidence documents CI runtime proof.
- [Overriding `_libdir` in the spec could surprise RPM macro consumers] -> The override is local to this application spec, documented with a comment, and keeps the exact `/usr/lib64` installed layout expected by Fedora validation.

## Open Questions

None.
