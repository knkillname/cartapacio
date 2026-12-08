# Design

## Context

See `proposal.md`. The UI tests already cover individual dialogs and actions,
and the domain tests cover scanning, links, search, and rewriting. Change 43
assembles those pieces into one lifecycle and adds a realistic dataset for
performance checks.

## Decisions

### 1. One lifecycle test, real UI actions

The end-to-end test starts the real application over a writable copy of the
`basic` fixture. It uses the New Page, Rename, Move, Search, Delete, and Undo
controls, with the fake trash service used by the existing UI tests. Assertions
check both the visible state and the files on disk.

### 2. Generated large vault

`LargeVault` creates 5,000 pages across 50 sections, one asset per section, and
links from every page to a root hub. The hub is used for the bulk-rewrite
benchmark. The generator writes deterministic page headers and never checks
5,000 files into git.

### 3. Separate performance marker and task

Performance tests carry `pytest.mark.performance`. The default pytest options
exclude that marker so `hatch run ci` stays focused on checks and the full
coverage suite. `hatch run perf` runs `tests/performance` with the marker
enabled and prints the measured timings.

### 4. Budgets from the interview

Measured on the release machine (12 logical CPUs, 14 GiB RAM, Wayland, Ubuntu
26.10):

| Measurement | Budget |
| --- | --- |
| 5,000-page scan | < 3 s |
| Search query | < 300 ms |
| Preview render | < 150 ms |
| Bulk rename/rewrite | < 30 s |
| UI freeze | < 1 s |

The scan budget is the cold-open proxy. The bulk rewrite measures a rename of
the hub linked from every page.

### 5. Flake hardening

If the full suite exposes timing races in existing UI tests, fix the wait or
teardown rather than weakening assertions. The lifecycle test uses
`wait_until` for every asynchronous state change.

## Risks / Trade-offs

- **Filesystem variance** → The budgets are measured on the documented machine;
  CI excludes performance tests to avoid unrelated runner failures.
- **Long performance run** → The generator and bulk rewrite are intentionally
  separate from the default suite.
- **UI timing** → The lifecycle test waits on observable state and file changes,
  not fixed sleeps.
