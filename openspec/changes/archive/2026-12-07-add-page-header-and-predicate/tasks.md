# Tasks

## 1. Dependency

- [x] 1.1 Add `PyYAML>=6.0` to `[project.dependencies]` in `pyproject.toml`; verify `hatch run python -c "import yaml; print(yaml.__version__)"` resolves the host package and `hatch test tests/domain -q` still passes.

## 2. Header parser

- [x] 2.1 Add `src/cartapacio/domain/page_header.py` with the content-type, supported-version, and 64 KiB constants, `HeaderProblem`, `PageHeaderError`, and extraction of the first `---` block into `PageHeader.raw`; verify with `tests/domain/test_page_header.py` cases for a valid block, later body fences, missing opening fence, missing closing fence, and an oversized header.
- [x] 2.2 Add required-field and value validation to `PageHeader`: exact content type, integer schema version of at least 1, timezone-aware ISO 8601 `created`, safe YAML loading, unknown-key tolerance, and `is_supported`; verify with `tests/domain/test_page_header.py` cases for a complete header, wrong MIME, missing and invalid schema versions, naive and invalid timestamps, malformed YAML, unsafe YAML tags, unknown keys, comments, schema version 1, and schema version 2.

## 3. Page predicate

- [x] 3.1 Add `src/cartapacio/domain/page_predicate.py` with `PathProblem`, `PageStatus`, `PageVerdict`, and `PagePredicate.evaluate` for the `.md` check, slug parsing, and verdict invariants; verify with `tests/domain/test_page_predicate.py` cases for a nested valid page, `My Page.md`, a PNG path, and verdict properties.
- [x] 3.2 Wire header errors and newer-schema handling into `PagePredicate.evaluate`; verify with `tests/domain/test_page_predicate.py` cases for missing header, malformed YAML, wrong MIME, missing fields, oversized headers, schema version 1, and schema version 2 classified as an unsupported page.

## 4. Domain boundary

- [x] 4.1 Confirm `tests/domain/test_import_boundary.py` covers the new modules and verify `hatch test tests/domain -q` passes without GTK loaded.

## 5. Integration verification

- [x] 5.1 Run `hatch check` and verify Ruff and Pyrefly pass.
- [x] 5.2 Run `hatch test --cover` and verify the suite passes and the 90% coverage gate is met.
- [x] 5.3 Run `openspec validate add-page-header-and-predicate --strict` and verify the change is valid.

## Workflow follow-up

- Review the verdict API and rejection reasons with the user.
- Archive the change after review and verification are accepted.
