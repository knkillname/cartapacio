# Tasks

## 1. Large vault and performance tests

- [x] 1.1 Add `tests/support/large_vault.py` with 5,000 pages, 50 sections,
  assets, and hub links.
- [x] 1.2 Add `tests/performance/test_budgets.py` for scan, search, preview,
  and bulk rewrite budgets.
- [x] 1.3 Add the `performance` marker and the `hatch run perf` task.

## 2. End-to-end lifecycle

- [x] 2.1 Add `tests/e2e/test_page_lifecycle.py` covering create, edit,
  preview, rename, move, search, delete, and undo.
- [x] 2.2 Use observable state and `wait_until` for every asynchronous step.

## 3. Verification

- [x] 3.1 Run `hatch check`, `hatch test --cover`, and `hatch run ci`.
- [x] 3.2 Run `hatch run perf` and record the measured budgets.
- [x] 3.3 Harden any UI test that flakes under the full suite.
- [x] 3.4 Document the machine profile, budgets, and commands in the README.

## Workflow follow-up

- [x] Archive the change.
