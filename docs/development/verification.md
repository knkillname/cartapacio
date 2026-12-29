---
mime: application/x-cartapacio-note
title: Verification
created: 2026-12-16T05:11:14+00:00
updated: 2026-12-29T04:05:40+00:00
tags:
  - documentation
  - development
---

# Verification

Run the shared strict verification gate from the repository root:

```bash
scripts/verify.sh
```

The script runs, in order:

1. `npm run format:check` — Prettier formatting check.
2. `npm run lint` — ESLint with TypeScript, Vue, and core/renderer import-purity rules, followed by `scripts/check-tsconfig.ts`, which rejects deprecated/removed compiler options and deprecation-marked option values in `tsconfig*`/`jsconfig*` files using the pinned latest TypeScript configuration schema.
3. `npm run typecheck` — `vue-tsc --noEmit` strict type checking.
4. `npm run check:limits` — every source file must stay at or below 1,000 lines.
5. `npm test` — Vitest unit, contract, store, component, and docs-notebook tests.
6. `npm run build` — production Electron/Vue build through electron-vite.
7. `npm run docs:check` — strict TypeDoc/TSDoc validation with broken links, invalid exports, and undocumented public core declarations treated as errors (`validation.invalidLink`, `validation.notDocumented`, and `treatWarningsAsErrors`).
8. `openspec validate --all --strict` — strict OpenSpec change and spec validation.
9. `node --import tsx scripts/check-spec-coverage.ts --links-only` — validates coverage manifest syntax, exact scenario references, and static evidence paths; the full threshold and ratchet gate runs with `npm run check:scenarios` after both child reports are generated.
10. `scripts/i18n.sh check` — gettext catalog syntax, format, and shipped-locale completeness.

Vitest includes packaging/installer fixture tests (`tests/electron/release-packaging.test.ts`), RPM packaging tooling and workflow fixture tests (`tests/electron/rpm-packaging.test.ts`), release metadata/workflow/devcontainer tests (`tests/electron/release-readiness.test.ts`), and TypeScript documentation-notebook validation (`tests/docs.test.ts`) covering front matter/H1 headings, relative links, config, live feature examples, and Electron/Vue/TypeScript stack guidance. Playwright Electron E2E tests run separately with `npm run test:e2e`, which builds the production bundles and runs `tests/e2e/app.spec.ts` and `tests/e2e/scenario-ui.spec.ts` (including About dialog and adaptive Read-width layout checks); on headless Ubuntu hosts prefix the command with `xvfb-run -a` (the shared CI workflow runs it when `config/playwright.config.ts` is present). Golden compatibility fixtures derived from the original Cartapacio reference live under `tests/fixtures/` and are validated by `npm test`. Manual host checks are recorded in the [Release Checklist](release-checklist.md). The [Spec Parity Audit](spec-parity.md) maps every adapted specification requirement and scenario to automated/manual evidence. Scenario coverage verification uses `openspec/coverage.yaml` and `scripts/check-spec-coverage.ts`; see [Scenario Coverage](scenario-coverage.md) for the manifest schema, Vitest/Playwright JSON reports, `npm run check:scenarios`, threshold/ratchet policy, and baseline updates. CI runs the full threshold gate after both test suites emit their reports; current coverage is 1053/1057 automated scenarios (99.62 %), with four host/visual scenarios retained as manual-only evidence and policy minimum/baseline 99 % / 1053 of 1057. CI also runs an unsigned RPM dry-run job on push, pull request, and `workflow_dispatch` that uploads `cartapacio-*.rpm` and its `.sha256` through `actions/upload-artifact`, then the `rpm-fedora` job installs that RPM in Fedora 43 with `dnf`, launches the packaged app under Xvfb, reinstalls it, and uninstalls it while checking user-data preservation; Ubuntu 26.04 runs structural RPM fixture tests with `rpmbuild`/`rpm`, `cpio`, and `file`. MCP verification (`tests/unit-core/mcp-catalog.test.ts`, `tests/unit-core/mcp-omd.test.ts`, `tests/electron/mcp-roots.test.ts`, `tests/electron/mcp-runtime-service.test.ts`, `tests/electron/mcp-stdio.test.ts`) validates the shared catalog/OpenMCP description, offline OpenMCP schema, root authorization, headless workspace behavior, CLI utility/error/EOF handling, stdio CRUD/resources/prompts, and unpacked release launcher handshakes.

## macOS verification and CI dry-run artifacts

The reusable verification workflow runs `macos` jobs for both hosted architectures: `arm64` on `macos-15` and `x64` on `macos-15-intel`, on push, pull request, and manual `workflow_dispatch` runs. Each job installs gettext and the OpenSpec CLI, runs `bash scripts/verify-platform.sh` (formatting, ESLint, `vue-tsc`, source line limits, cross-platform Vitest suites with Linux-only Debian/RPM/installer suites explicitly guarded, production build, strict TypeDoc, strict OpenSpec validation, scenario links, and i18n catalog checks), runs Playwright Electron E2E directly without Xvfb, stages `Cartapacio.app` with `scripts/package-macos.ts`, ad-hoc signs/finalizes and ZIPs it with `scripts/finalize-macos.ts --mode adhoc`, and runs `scripts/macos-ci-smoke.sh` to validate the ZIP/checksum, installer/update path, user-data preservation, MCP launcher, and a packaged `Cartapacio.app` fixture notebook launch through `scripts/packaged-app-smoke.ts`. Because ad-hoc PR/main artifacts are not Developer ID notarized, the smoke script stubs only the Gatekeeper/stapler checks while exercising real checksum, `codesign`, `ditto`, MCP launcher, packaged app launch, atomic replacement, repair, and user-data preservation. Each job uploads `macos-dry-run-<arch>` with `Cartapacio-<version>-<arch>.zip`, its `.sha256`, and `macos-validation-<arch>.log` through `actions/upload-artifact` without creating a release tag. Tag releases use the separate fail-closed `macos` job in `release.yml` with Developer ID signing and real notarization/stapling/Gatekeeper verification.

On Ubuntu 26.04 without a Mac, the same logic is validated by fixture-based staging tests (`tests/electron/macos-packaging.test.ts`), fake-tool signing/notarization orchestration and secret-redaction tests, stubbed installer/update failure-path tests (`tests/electron/scenario-install-macos.test.ts`), injected-platform host/locale tests (`tests/electron/lifecycle.test.ts`, `tests/electron/locale-adapter.test.ts`, `tests/electron/node-storage.test.ts`, `tests/electron/platform-adapters.test.ts`), and workflow contract tests (`tests/electron/macos-release-workflows.test.ts`). Real macOS bundle launch, Electron E2E, binary code signing, notarization/stapling, Gatekeeper acceptance, and host menu/Finder behavior remain macOS CI/host checks; the smoke script is intentionally limited to ad-hoc artifacts on non-tag runs.

## Fedora RPM container validation

The verification workflow runs its `rpm` and `rpm-fedora` jobs for both supported architectures: `x86_64` on `ubuntu-26.04` with Docker platform `linux/amd64`, and `aarch64` on `ubuntu-26.04-arm` with `linux/arm64`. Each `rpm` matrix job builds a real release RPM with `scripts/package-release.sh` and uploads a matching `rpm-dry-run-<arch>` artifact plus its `.sha256` on push, pull request, and manual `workflow_dispatch` runs. The matching `rpm-fedora` job downloads that artifact and runs `scripts/rpm-fedora-smoke.sh` inside a `fedora:43` container on the same platform: `dnf` installs the downloaded RPM, the packaged app launches under Xvfb and renders a fixture notebook page through the dependency-free CDP smoke, `cartapacio-mcp --version` runs, `dnf reinstall` succeeds with hashes of notebooks/preferences/state unchanged, and `dnf remove cartapacio` removes package files while preserving user data. This is the runtime evidence complementing the Ubuntu-local `rpmbuild`/`rpm` fixture tests; no local Fedora machine is needed.

## Performance and security verification baseline

The large-notebook stress test (`tests/unit-core/search.test.ts`) generates a deterministic fixture with 1,000 marker-valid pages plus nested folders, bundles, assets, ignored folders, and pending tasks; it verifies scan/task/sidebar/search correctness, early scan cancellation, stale-generation rejection, and logs timing/memory measurements. Job tests also verify bounded worker/utility-process crash isolation, streaming search batches, and superseded-search cancellation. Latest recorded baseline (2026-12-27): scan 75.0ms, task aggregation 139.5ms, sidebar flattening 0.2ms, search 51.5ms, heap delta 16.6MB, flattened pages 1,010; job-core search 2.0ms; 400-page inline batch/cancel 126ms; 300-page superseded-generation cancel 95ms.

Security checks in `tests/electron/ipc-security.test.ts` and adapter suites cover payload validation, opaque workspace authorization, cancellation hooks, external URL allowlisting, navigation/window-open/webview/permission denial, session-level network denial (http/https/ws/wss except trusted dev renderer origin), CSP directives (`connect-src 'none'`, script/style/asset restrictions), asset protocol traversal/symlink/MIME rejection, opener blocked extensions, and safe SVG/Math/Mermaid rendering. Packaging enables Electron fuses during release builds. Run `bash scripts/verify.sh` and the focused stress/security tests before release; record environment-specific timings and any deviations in the [Release Checklist](release-checklist.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
