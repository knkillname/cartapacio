# Proposal

## Why

OpenSpec verification of the archived `add-rpm-packaging` change found one warning and two suggestions: the Fedora runtime job covered only x86_64, the RPM spec used a fixed library macro instead of the design's `%{_libdir}` convention, and the Fedora runtime evidence was represented indirectly in coverage. The repository also lacks an explicit written gate requiring all verification findings to be resolved before archiving a change.

## What Changes

- Run the verification workflow's RPM dry-run build and Fedora 43 install/launch/reinstall/remove validation on both `x86_64` (`ubuntu-26.04`) and `aarch64` (`ubuntu-26.04-arm`) runners on push, pull request, and `workflow_dispatch`, uploading architecture-specific `rpm-dry-run-<arch>` artifacts.
- Make `packaging/rpm/cartapacio.spec` use `%{_libdir}` with an explicit `/usr/lib64` definition for the supported Fedora baseline so implementation and the archived design decision agree without changing the package payload.
- Add a `Fedora RPM container validation` documentation section and link it as manual evidence for the Fedora runtime scenario in `openspec/coverage.yaml`, while keeping the automated workflow-contract test link.
- Record the new OpenSpec policy in `AGENTS.md`, `docs/development/openspec-workflow.md`, and `openspec/config.yaml`: resolve every CRITICAL, WARNING, and SUGGESTION finding from verification before archiving a change.
- Add contract-test assertions for the two-architecture RPM verification matrix and the documented verification-before-archive policy.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

No spec-level behavior changes (`skip_specs: true`); this follow-up resolves verification findings and tooling/documentation policy without changing package or app behavior.

## Impact

- Workflows: `.github/workflows/verify.yml`.
- Packaging and tests: `packaging/rpm/cartapacio.spec`, `tests/electron/rpm-packaging.test.ts`, `tests/unit-core/scenario-install-development-environment.test.ts`, `tests/docs-scenarios-project-documentation.test.ts`.
- Documentation and coverage: `AGENTS.md`, `openspec/config.yaml`, `docs/development/openspec-workflow.md`, `docs/development/verification.md`, `docs/development/release-checklist.md`, and `openspec/coverage.yaml`.
