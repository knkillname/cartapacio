# Tasks

## 1. Scenario catalog, manifest, and link-only validation

- [x] 1.1 Implement `scripts/spec-scenario-coverage/scenarios.mjs` to extract exact `(spec, requirement, scenario)` tuples from `openspec/specs/**/spec.md`, preserve deterministic ordering, and reject duplicate tuples; verify focused tests cover all main specs, duplicate fixture detection, headings outside requirements, and deterministic output.
- [x] 1.2 Implement `scripts/spec-scenario-coverage/manifest.mjs` to load `openspec/coverage.yaml`, validate policy (positive percentage up to two decimals, non-negative integer baseline with `covered <= total`, `total > 0`), validate unique scenario entries and strict test/manual evidence shapes, normalize repo-relative paths, and validate manual document sections and referenced test file existence; verify tests cover valid manifests and each malformed/unknown/duplicate/missing-reference failure mode.
- [x] 1.3 Implement the CLI entry `scripts/check-spec-coverage.mjs` with argument parsing for manifest/spec paths, `--links-only`, deterministic diagnostics with machine-readable codes, and non-zero exit codes; verify CLI tests on temporary fixture repositories cover valid link-only runs, unknown scenario references, duplicate entries, malformed YAML, invalid evidence, and missing files.
- [x] 1.4 Add unit/contract tests for policy validation edge cases (zero/negative/>100/too many decimals, invalid baselines, missing policy, unknown evidence runner/type) and verify every failure includes an actionable diagnostic naming the offending field or tuple.

## 2. Runner reports, coverage calculation, and policy enforcement

- [x] 2.1 Implement `scripts/spec-scenario-coverage/reports.mjs` with Vitest JSON and Playwright JSON adapters, repo-relative POSIX path normalization, full test title matching, passed/failed/skipped/missing classification, duplicate-match ambiguity detection, and actionable missing/malformed report errors; verify tests use representative fixtures for both runners covering passed, failed, skipped, missing, renamed, and path-normalization cases.
- [x] 2.2 Implement `scripts/spec-scenario-coverage/coverage.mjs` to resolve test links against reports, deduplicate multiple links per scenario, support one passing test covering multiple scenarios, keep manual evidence separate, compute global/per-spec covered/total/percentage values using all main-spec scenarios, and produce deterministic human and JSON report structures; verify tests cover many-to-many links, uncovered scenarios, manual-only scenarios, empty spec edge cases, and sorted per-spec totals.
- [x] 2.3 Implement policy evaluation with exact basis-point threshold comparison and cross-multiplied ratchet comparison; verify tests cover exact minimum boundary pass, below-minimum fail, ratchet equal pass, regression above minimum fails, invalid policy fails, and reported current/minimum/baseline values.
- [x] 2.4 Implement full CLI mode with default report paths, `--vitest-report`/`--playwright-report`, `--json`, and `--update-baseline`; verify CLI fixtures cover passing coverage, threshold failure, broken evidence, missing report, invalid policy, JSON output schema, and baseline updates that change only baseline metadata, preserve scenario links, refuse regressions, and write atomically.

## 3. Reporter configuration, scripts, and initial manifest

- [x] 3.1 Configure Vitest and Playwright to emit JSON reports to `out/test-results/vitest.json` and `out/test-results/playwright.json` while preserving normal console reporters; verify by running the relevant suites and checking both report files contain test results and no application behavior changes.
- [x] 3.2 Add npm scripts `check:scenarios`, `check:scenarios:links`, and `update:scenario-baseline`, and add the link-only scenario check to `scripts/verify.sh` after OpenSpec strict validation; verify script/CLI tests and shell inspection cover the command ordering and non-zero propagation.
- [x] 3.3 Create `openspec/coverage.yaml` with policy and seed automated evidence links for scenarios covered by existing Vitest tests, leaving untested/manual-only scenarios absent or manual-only; verify `check:scenarios:links` passes and the link report identifies no unknown/duplicate references.
- [x] 3.4 Add automated Playwright evidence links, measure current scenario coverage with both JSON reports, set `policy.minimumPercent` to the floor of the measured percentage and `baseline` to the measured covered/total values, and verify the full `check:scenarios` command passes locally with both reports.

## 4. CI and release gate integration

- [x] 4.1 Update `.github/workflows/verify.yml` so the full scenario coverage gate runs after the Vitest and Playwright report-producing steps, and confirm the tag release workflow inherits the reusable verification gate before publication; verify workflow contract tests assert the report generation, coverage step ordering, and failure propagation.
- [x] 4.2 Add integration/contract tests for CI-style full runs using fixture reports that prove invalid evidence, below-minimum coverage, and ratchet regression make verification fail and prevent release publication; verify targeted tests pass.

## 5. Documentation and refactoring

- [x] 5.1 Update the relevant documentation notebook pages (verification, release checklist, spec parity/contributor workflow, and a dedicated scenario coverage guide) with manifest schema, commands, report semantics, baseline workflow, manual evidence separation, and CI behavior; refresh `updated` timestamps and relative links, and verify `npm test -- tests/docs.test.ts` and `scripts/verify.sh` pass.
- [x] 5.2 Refactor the new coverage modules and CLI to remove duplication, simplify interfaces while preserving specified behavior, keep files below 1,000 lines with module overviews/TSDoc, and verify `scripts/verify.sh`, `openspec validate --all --strict`, and the full scenario coverage command pass.

## Workflow follow-up

- Archive the change after implementation, strict verification, and repository review requirements are satisfied.
- After archiving, add coverage manifest links for the new `spec-scenario-coverage` and `release-readiness` scenarios, update the measured baseline/percentage documentation, and rerun `npm run check:scenarios`.
- Validate the archived specs and publish the implementation according to the repository workflow.
