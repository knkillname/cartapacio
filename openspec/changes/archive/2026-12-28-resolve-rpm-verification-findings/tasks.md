# Tasks

## 1. Resolve RPM verification findings

- [x] 1.1 Update `.github/workflows/verify.yml` so `rpm` and `rpm-fedora` jobs matrix over `x86_64` (`ubuntu-26.04`, `linux/amd64`) and `aarch64` (`ubuntu-26.04-arm`, `linux/arm64`), upload/download architecture-specific `rpm-dry-run-<arch>` artifacts, and validate the matching RPM in Fedora 43; verify workflow contract tests and YAML parsing.
- [x] 1.2 Update `packaging/rpm/cartapacio.spec` to define `%global _libdir /usr/lib64` and use `%{_libdir}` consistently so the archived design decision and implementation match without changing package paths; verify RPM fixture tests, `rpm -qpl`, and Fedora smoke still pass.
- [x] 1.3 Add the `Fedora RPM container validation` section to `docs/development/verification.md`, link it as manual evidence for the Fedora runtime scenario in `openspec/coverage.yaml`, update release-checklist wording for both architectures, and verify `npm run check:scenarios:links` plus `npm run check:scenarios`.
- [x] 1.4 Codify the verify-before-archive rule in `AGENTS.md`, `docs/development/openspec-workflow.md`, and `openspec/config.yaml`, add documentation policy assertions in `tests/docs-scenarios-project-documentation.test.ts`, and update the two-architecture workflow assertions in `tests/electron/rpm-packaging.test.ts` and `tests/unit-core/scenario-install-development-environment.test.ts`.

## 2. Verification and refactor

- [x] 2.1 Update relevant documentation timestamps and links, then verify `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`; confirm all earlier RPM verification warning/suggestions are resolved.
- [x] 2.2 Refactor the workflow matrix expressions, RPM spec macro usage, and contract tests for clarity and reuse without changing specified behavior, keep source files below 1,000 lines, re-run `bash scripts/verify.sh`, `xvfb-run -a npm run test:e2e`, `npm run check:scenarios`, and `openspec validate --all --strict`, then archive the change and commit/push it.
