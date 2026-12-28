# Design

## Context

See `proposal.md` and `specs/spec-scenario-coverage/spec.md` for motivation and behavior. The repository currently has 31 OpenSpec specs, 297 requirements, and 970 scenarios, with 59 Vitest files and a Playwright E2E suite. Vitest and Playwright are already installed, the `yaml` package is already a runtime dependency, and `scripts/verify.sh` is the shared strict gate. CI runs `scripts/verify.sh` followed by Playwright under Xvfb, and the tag release workflow calls the reusable verification workflow.

There is no OpenSpec-native scenario-to-test link or coverage percentage. OpenSpec remains the source of truth for scenarios; a repository-local manifest and checker own traceability and coverage enforcement.

## Goals / Non-Goals

**Goals:**

- Make every scenario addressable by its exact capability, requirement, and scenario names without adding non-OpenSpec syntax to main specs.
- Link scenarios to concrete passed Vitest/Playwright tests or existing manual verification sections, with many-to-many support.
- Calculate scenario coverage as covered scenarios divided by all main-spec scenarios; allow untested scenarios while enforcing a configurable positive minimum and a non-decreasing baseline.
- Fail hard on malformed manifests, unknown/duplicate scenario references, broken/missing/renamed/failed test links, missing reports, invalid policy, regression below baseline, or coverage below minimum.
- Keep manual evidence visible but never counted as automated test coverage.
- Run static manifest/link integrity checks locally in `scripts/verify.sh` and the full report-backed gate in CI/release after both test suites generate reports.
- Seed the manifest from currently automated coverage, measure the initial floor, and ratchet upward without inventing tests for uncovered scenarios.

**Non-Goals:**

- Requiring 100% scenario coverage or requiring a unit test for every scenario.
- Replacing code coverage, mutation testing, or human review of test quality.
- Treating manual verification as automated coverage.
- Generating semantic tests automatically or inferring links from test names.
- Modifying the OpenSpec CLI, its schema, or the syntax of `openspec/specs/**/spec.md`.
- Enforcing one-to-one scenario/test links; one test can cover several scenarios and one scenario can have several tests.

## Decisions

### Manifest and exact scenario identity

Add `openspec/coverage.yaml` as the single machine-readable manifest:

```yaml
policy:
  minimumPercent: 55
  baseline:
    covered: 520
    total: 970

scenarios:
  - spec: productivity-workflow
    requirement: Inline capture field
    scenario: Gear opens layout settings
    evidence:
      - type: test
        runner: playwright
        file: tests/e2e/app.spec.ts
        title: captures, clarifies, navigates, and opens settings with the keyboard only
      - type: manual
        document: docs/development/manual-ui-verification.md
        section: Productivity plugin
```

- Scenario identity is the exact tuple `(spec, requirement, scenario)` parsed from `### Requirement:` and `#### Scenario:` headings in `openspec/specs/<spec>/spec.md`. No heading comments or new OpenSpec syntax are needed.
- Scenario entries are optional: an unlisted scenario is valid and reported uncovered. A listed tuple that does not match a current scenario is an error; duplicate tuples are errors.
- `minimumPercent` is a positive numeric percentage (0 < value <= 100, up to two decimal places). `baseline.covered` and `baseline.total` are non-negative integers with `covered <= total` and `total > 0`. Values are represented with basis-point/integer arithmetic for threshold checks and cross-multiplication for ratchet checks to avoid floating-point boundary errors.
- Evidence entries have a strict shape:
  - `type: test` requires `runner` (`vitest` or `playwright`), repo-relative `file`, and exact test title as reported by the runner (including Vitest describe/full name).
  - `type: manual` requires repo-relative `document` and existing heading `section` text.
  - Unknown types, runners, missing fields, absent files/documents/sections, or invalid paths are manifest errors.
- Exact names make renames explicit: renaming a spec scenario or test causes a clear failure so the manifest is updated in the same change. Alternatives considered: slug-based IDs (more compact but require collision rules and a generated spec/comment convention) and inline spec comments (pollute OpenSpec source and require parser changes). Exact tuples keep OpenSpec untouched and are simpler.

### Runner reports and evidence resolution

- Configure Vitest to emit JSON to `out/test-results/vitest.json` and Playwright to emit JSON to `out/test-results/playwright.json` while keeping normal human-readable console output.
- Normalize reporter paths to repo-relative POSIX paths. Vitest adapter reads `testResults[].name` and `assertionResults[].fullName/title/status`; Playwright adapter recursively walks suites/specs and normalizes file, title, and test result status.
- Supported passed statuses are exact runner success statuses (`passed`). Failed, timed-out, skipped, pending, todo, interrupted, or missing results are not passing. A manifest link that matches no result, matches a non-passing result, or is ambiguous within a file fails the gate.
- The full gate requires every runner referenced by an automated link to have a readable report. A missing/unreadable report fails with a message naming the runner and expected path/flag. `--links-only` mode validates manifest/spec/evidence shape, file existence, and manual document sections without requiring runner reports or calculating pass/fail coverage.
- One scenario counts once if any linked automated test passed; one test can be linked to multiple scenarios. Duplicate links within the same scenario are deduplicated. Manual links never contribute to the automated numerator.
- Alternatives considered: statically scanning test source with regexes (misses runtime status and renames), relying on test titles alone without a manifest (implicit and ambiguous), or running tests inside the checker (couples coverage to runner execution and slows local checks). Manifest plus runner JSON keeps execution and evaluation separate and testable.

### Coverage calculation, policy, and baseline update

- `coveredScenarios` = scenarios with at least one passing automated test link.
- `totalScenarios` = all `#### Scenario:` entries across `openspec/specs/**/spec.md`.
- `coveragePercent = coveredScenarios / totalScenarios * 100`, formatted to two decimals for output. Threshold comparison uses exact integer arithmetic: `covered * 10000 >= minimumBasisPoints * total`.
- Policy checks, in order:
  1. Manifest/spec/evidence validation and report resolution.
  2. Minimum check: current ratio >= `minimumPercent`.
  3. Ratchet check: `covered * baseline.total >= baseline.covered * total` (coverage ratio must not decrease relative to stored baseline).
- `--update-baseline` is accepted only when all links are valid, current coverage passes the minimum, and current ratio is not below the stored baseline. It updates only `policy.baseline.covered/total` to the current values and preserves scenario entries and other manifest data; writes are atomic and deterministic. It refuses to lower a baseline. Baseline increases are still reviewed in version control.
- Human output is deterministic: global summary, threshold/baseline status, manual-only count, uncovered count, per-spec rows sorted by spec id, and uncovered scenario tuples when requested. `--json` emits a stable structured object with `covered`, `total`, `coveragePercent`, `minimumPercent`, `baseline`, `passed`, `bySpec`, `uncovered`, `manualOnly`, and diagnostics for tooling and tests.
- Exit codes: `0` all checks pass; non-zero for manifest/policy/evidence/report/threshold/ratchet failures. Diagnostics include machine-friendly codes and exact scenario/test references.

### Tooling layout and integration

- Keep repo tooling out of the application bundle. Create pure ESM modules under `scripts/spec-scenario-coverage/`:
  - `scenarios.mjs` — spec heading extraction, exact tuple validation, duplicate detection.
  - `manifest.mjs` — YAML schema/policy validation, evidence validation, baseline update edit.
  - `reports.mjs` — Vitest and Playwright JSON report adapters, path normalization, status classification.
  - `coverage.mjs` — link resolution, coverage calculation, policy/ratchet evaluation, deterministic report builders.
  - CLI entry `scripts/check-spec-coverage.mjs` — argument parsing (`--manifest`, `--specs-dir`, `--vitest-report`, `--playwright-report`, `--links-only`, `--json`, `--update-baseline`), file IO, atomic baseline write, exit codes.
- Use the existing `yaml` dependency. Keep every module documented with an overview and exported TSDoc; stay under the 1,000-line limit. Files are tested through CLI fixtures and focused module tests using temporary fixture specs/manifests/reports.
- Add npm scripts:
  - `check:scenarios`: run full coverage gate from default report paths (`out/test-results/vitest.json`, `out/test-results/playwright.json`).
  - `check:scenarios:links`: run `--links-only` mode.
  - `update:scenario-baseline`: run full validation with `--update-baseline` (refuses below-minimum/regression).
- `scripts/verify.sh` runs `check:scenarios:links` after OpenSpec strict validation so manifest/spec drift fails locally without requiring Playwright execution.
- `scripts/verify.sh` continues running Vitest (emitting its JSON report); the Playwright CI step emits the Playwright JSON report; the CI verification workflow adds a final full `check:scenarios` step after both suites. The reusable verify workflow is used by the tag release workflow, so release publication is blocked when the coverage gate fails.
- Initial manifest seeding: map currently automated Vitest/Playwright tests to the scenarios they actually cover, without labeling manual-only or untested scenarios as covered. Run the full gate, measure current covered/total, set `baseline` to that measured ratio and `minimumPercent` to the floor of the measured percentage (at least a positive configured value), and commit the resulting manifest. The ratchet then prevents coverage from decreasing and future changes raise the baseline deliberately.

### Diagram

```mermaid
classDiagram
    class ScenarioCatalog {
      +load(specsDir): ScenarioTuple[]
      +validateTuples()
    }
    class CoverageManifest {
      +load(path)
      +validatePolicy()
      +validateScenarioRefs(catalog)
      +updateBaseline(covered, total)
    }
    class RunnerReports {
      +loadVitest(path)
      +loadPlaywright(path)
      +resolve(file, title)
    }
    class CoverageEvaluator {
      +calculate(manifest, catalog, reports): CoverageResult
      +evaluatePolicy(result, policy): PolicyResult
    }
    class CoverageReporter {
      +human(result, policy)
      +json(result, policy)
    }
    class CoverageCli {
      +parseArgs()
      +run()
    }
    CoverageCli --> ScenarioCatalog
    CoverageCli --> CoverageManifest
    CoverageCli --> RunnerReports
    CoverageCli --> CoverageEvaluator
    CoverageCli --> CoverageReporter
    CoverageEvaluator --> ScenarioCatalog
    CoverageEvaluator --> CoverageManifest
    CoverageEvaluator --> RunnerReports
```

## Risks / Trade-offs

- **Initial mapping effort across 970 scenarios** → seed only genuine automated links from existing tests, report uncovered scenarios explicitly, set baseline to measured coverage, and use ratchet to prevent regression instead of blocking on 100%.
- **Test renames or file moves break exact links** → checker fails with exact file/title mismatch; update manifest in the same change. Report ambiguity explicitly rather than guessing.
- **Threshold can be gamed with shallow tests** → link validation proves existence and passing status, not test quality; keep human review and `openspec-verify-change`, and optionally add mutation/assertion checks later.
- **Reporter JSON format/version differences** → isolate runner adapters, pin fixtures to current Vitest/Playwright report shapes, and fail with actionable diagnostics when report structure is invalid.
- **CI coverage step requires both runner reports** → Vitest always emits its report during verification; Playwright runs in its existing CI step before the final coverage gate; missing reports fail clearly. Local verify keeps a link-only check while docs describe the full local command.
- **Baseline updates could hide regressions** → update command refuses to lower baseline and refuses when below minimum; manifest changes are reviewed in git.
- **Manual evidence could be mistaken for automated coverage** → manual links are validated and reported separately, never included in the automated numerator or threshold.

## Migration Plan

- Add manifest checker and `openspec/coverage.yaml` with policy and seeded automated links; first run in links-only mode to establish clean spec/manifest alignment, then run full report-backed coverage and record measured baseline.
- Enable the full coverage step in CI after both test suites; keep local `scripts/verify.sh` links-only plus normal test run. Rollback removes the extra CI/verify step and manifest files; application code and OpenSpec specs are unaffected.
- No application data or user notebook migration is required.
