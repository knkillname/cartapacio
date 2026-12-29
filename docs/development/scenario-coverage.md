---
mime: application/x-cartapacio-note
title: Scenario Coverage
created: 2026-12-27T22:45:00+00:00
updated: 2026-12-29T14:00:00+00:00
tags:
  - documentation
  - development
---

# Scenario Coverage

Scenario coverage measures how many OpenSpec scenarios have at least one **passing automated test** linked to them. It is not line coverage and does not require every scenario to have a unit test. Manual evidence is validated and reported separately but never counted in the automated percentage.

## Manifest

`openspec/coverage.yaml` contains the policy and scenario evidence links. Scenario identities are exact `(spec, requirement, scenario)` tuples from `openspec/specs/<spec>/spec.md`; no extra identifiers are added to main specs.

```yaml
policy:
  minimumPercent: 99
  baseline:
    covered: 993
    total: 997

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
        section: Manual UI Verification
```

- Unlisted scenarios are valid and reported as uncovered.
- Unknown or duplicate scenario references, malformed YAML, missing files, invalid paths, and missing manual document headings are errors.
- A test link names `runner` (`vitest` or `playwright`), repo-relative `file`, and exact test title as reported by the runner. Vitest uses the full test name including describe chains; Playwright uses the spec title.
- One scenario counts once even with multiple passing tests, and one test can link to multiple scenarios.
- A linked test that is missing, renamed, failed, skipped, or ambiguous makes the gate fail.

## Commands

```bash
npm test
npm run test:e2e
npm run check:scenarios
```

Vitest writes `out/test-results/vitest.json` and Playwright writes `out/test-results/playwright.json` while keeping the normal console output. `npm run check:scenarios` reads both reports, validates evidence, calculates coverage, and enforces policy.

Other commands:

```bash
npm run check:scenarios:links
npm run update:scenario-baseline
node --import tsx scripts/coverage/check-spec-coverage.ts --json
```

- `check:scenarios:links` validates manifest/spec/evidence structure without reports; `scripts/verify/verify.sh` runs this check after strict OpenSpec validation.
- `check:scenarios` requires the reports and is the full threshold/ratchet gate.
- `update:scenario-baseline` records the current covered/total values as the new baseline only when evidence is valid, coverage is at least the minimum, and coverage has not regressed; it changes only baseline metadata.
- `--json` prints the deterministic machine-readable report with covered/total counts, percentages, per-spec rows, uncovered/manual-only scenarios, and diagnostics.

## Policy

- Coverage is `covered scenarios / total scenarios` across all main specs.
- The minimum check uses exact integer basis-point arithmetic; the ratchet check uses cross-multiplication against the stored baseline ratio so coverage cannot decrease.
- The policy was seeded from existing tests, then expanded with component/Playwright/installer tests, manual evidence, and the spec-code alignment suite: 1075/1079 scenarios have automated evidence (99.63 %), 4 host/visual scenarios are manual-only, and the policy is minimum 99 % with baseline 1075/1079. Raise the baseline after adding tests rather than lowering it.
- Manual-only scenarios are visible in reports and coverage totals do not count them as automated coverage.

## CI integration

The reusable verification workflow runs `npm test` (emitting the Vitest report), runs Playwright under Xvfb (emitting the Playwright report), and then runs `npm run check:scenarios`. The tag release workflow invokes the same verification workflow, so broken evidence, below-minimum coverage, or ratchet regression blocks publication. The local shared `scripts/verify/verify.sh` retains the link-only gate so contributors do not need a display to validate manifest/spec integrity.

See also: [Verification](verification.md), [Release Checklist](release-checklist.md), [Spec Parity Audit](spec-parity.md), and [MCP Server and OpenMCP](mcp-server.md).

Back to [Development](../development.md) or [Cartapacio Documentation](../home.md).
