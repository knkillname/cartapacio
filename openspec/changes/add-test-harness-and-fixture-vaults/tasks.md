# Tasks

## 1. VaultBuilder and test fixtures

- [x] 1.1 Add `tests/support/vault.py` with a class-based `VaultBuilder` exposing `root`, `add_section`, `add_page`, `add_attachment`, `add_raw`, and `close`, using a fixed `CREATED` timestamp and the page header fields from Change 07; verify with a new `tests/integration/test_vault_builder.py` that checks the header, H1, body, attachment, raw invalid content, and cleanup.
- [x] 1.2 Add `tests/conftest.py` with a `vault` fixture that yields a temporary `VaultBuilder`, plus a helper that copies a checked-in fixture into `tmp_path`; verify a test uses both and that the temporary directory is removed after teardown.

## 2. Checked-in fixture vaults

- [x] 2.1 Create `tests/fixtures/vaults/basic` with the pages, sections, `w/` namespace, child page, PNG attachment, invalid slug, missing header, malformed YAML, newer schema, Unicode name, leading digit, and case variant from `design.md`; verify a new `tests/integration/test_fixture_vaults.py` asserts the expected inventory.
- [x] 2.2 Create `tests/fixtures/vaults/links` with inline, image, reference-definition, raw HTML, external, broken, code-span, fenced-code, and nested relative links from `design.md`; verify the inventory test asserts every expected destination and source page.
- [x] 2.3 Add fixture-contract assertions to `tests/integration/test_fixture_vaults.py` that every valid static page uses the documented MIME type, schema version, and fixed `created` value, and that invalid files carry the intended defect; verify the test passes without reading filesystem mtimes.

## 3. Fixture refresh command and documentation

- [x] 3.1 Add a `fixture` script to `[tool.hatch.envs.default.scripts]` that replaces `/tmp/cartapacio-test` with a fresh copy of `tests/fixtures/vaults/basic`; verify `hatch run fixture` succeeds and `/tmp/cartapacio-test/Home.md` exists.
- [x] 3.2 Update `README.md` with the fixture paths, the `hatch run fixture` command, the `xvfb` prerequisite, and `xvfb-run -a hatch test tests/ui -q`; verify each documented command runs as written.

## 4. UI smoke test

- [x] 4.1 Add `tests/ui/test_fixture_vault.py` that launches the shell with the `basic` fixture path and `MemorySettingsFactory`, asserts `last-vault` records the path, and confirms the welcome placeholder still appears; verify with `xvfb-run -a hatch test tests/ui/test_fixture_vault.py -q`.

## 5. Integration verification

- [x] 5.1 Run `hatch check` and verify Ruff and Pyrefly pass.
- [x] 5.2 Run `hatch test --cover` and verify the suite passes and the 90% coverage gate is met.
- [x] 5.3 Run `xvfb-run -a hatch test tests/ui -q` and verify the UI layer passes under a virtual display.
- [x] 5.4 Run `openspec validate add-test-harness-and-fixture-vaults --strict` and verify the change is valid.

## Workflow follow-up

- Review the fixture inventory and run the manual GUI recipe with `/tmp/cartapacio-test`.
- Archive the change after review and verification are accepted.
