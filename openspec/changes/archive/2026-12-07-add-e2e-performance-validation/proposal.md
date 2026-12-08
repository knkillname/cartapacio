# Proposal

## Why

Changes 01–42 test individual features, but there is no single test that proves
the complete page lifecycle, and no evidence that a realistic 5,000-page vault
stays within the release budgets. Change 43 adds both, so the release is backed
by end-to-end and performance evidence instead of feature-level tests alone.

## What Changes

- Add an end-to-end UI test for create → edit → preview → rename → move →
  search → delete → undo on a writable fixture copy.
- Add a reusable large-vault generator with 5,000 pages, sections, assets, and
  links.
- Add performance tests for scan/startup, search, preview rendering, and a bulk
  rename rewrite, using the agreed budgets.
- Add `hatch run perf` and exclude the performance marker from the default CI
  suite.
- Document the machine profile and measured budgets.
- Harden any UI tests that prove flaky under the full suite.

## Capabilities

### New Capabilities

- `release-validation`: End-to-end lifecycle coverage and reproducible
  performance budgets for a realistic Wiki Folder.

### Modified Capabilities

None.

## Impact

- `tests/e2e/test_page_lifecycle.py`: new end-to-end scenario.
- `tests/performance/test_budgets.py`: new performance checks.
- `tests/support/large_vault.py`: reusable 5,000-page generator.
- `pyproject.toml`: `e2e` and `performance` markers, default exclusion, `perf`
  task.
- `README.md`: performance and end-to-end verification commands.
- Existing UI tests that expose teardown or timing races.
