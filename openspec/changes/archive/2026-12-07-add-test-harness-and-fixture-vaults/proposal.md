# Proposal

## Why

Later changes need repeatable Wiki Folders for parser, scanner, link, and UI
tests. Without a shared fixture builder, every test would hand-write page
headers, invalid files, attachments, and link shapes, making failures noisy and
fixtures inconsistent. Change 05 establishes that test harness before the
domain changes depend on it.

## What Changes

- Add a class-based `VaultBuilder` test helper in `tests/support/` that writes
  disposable Wiki Folders with valid pages, sections, page namespaces,
  attachments, invalid files, links, and Unicode names.
- Add deterministic checked-in fixture vaults at
  `tests/fixtures/vaults/basic` and `tests/fixtures/vaults/links`, with fixed
  front-matter `created` values and no dependence on filesystem mtimes.
- Add pytest fixtures that build a fresh temporary vault per test.
- Add a `hatch run fixture` script that refreshes `/tmp/cartapacio-test` from
  the checked-in `basic` vault for manual GUI recipes.
- Document the headless `xvfb-run` UI test path and add a UI smoke test that
  launches the shell with a fixture vault path.
- Use the existing `--vault` option only to record `last-vault`; rendering the
  fixture contents stays out of scope until Change 16.
- Keep the `cartapacio.debug scan` and `links` commands out of this change.
  They land in Changes 09 and 11 when the scanner and resolver exist.

## Capabilities

### New Capabilities

None. This is test infrastructure and developer tooling with no spec-level
system behavior, so the change sets `skip_specs: true`.

### Modified Capabilities

None.

## Impact

- `tests/support/`: new `VaultBuilder` and pytest fixture support.
- `tests/fixtures/vaults/`: checked-in `basic` and `links` Wiki Folders.
- `tests/integration/` and `tests/ui/`: fixture inventory and smoke tests.
- `pyproject.toml`: new `fixture` Hatch script.
- `README.md`: fixture refresh and headless UI test commands.
- No runtime dependencies, public APIs, or user-facing behavior changes.
