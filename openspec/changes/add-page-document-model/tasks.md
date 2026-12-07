# Tasks

## 1. Page document model

- [ ] 1.1 Add `src/cartapacio/domain/page.py` with the frozen `Page` dataclass (`slug`, `header`, `body`), `PageDocumentError`, `is_supported`, `from_document`, and `to_document`; verify with `tests/domain/test_page.py` cases for a supported page, body splitting after the closing fence, an unsupported newer page, and ignored missing-header, invalid-slug, and non-Markdown inputs.
- [ ] 1.2 Add round-trip tests in `tests/domain/test_page.py` for a header with a comment and unknown key, CRLF line endings, and an unchanged body; verify `Page.from_document(...).to_document()` returns the original text and that the H1 does not affect identity.

## 2. Creation template

- [ ] 2.1 Add `Page.create(slug, created)` in `src/cartapacio/domain/page.py` with the content type, schema version 1, quoted UTC `created` timestamp, blank line, `# <display name>`, and trailing blank line; verify exact top-level and nested templates in `tests/domain/test_page.py`, including a leaf H1 for a nested slug.
- [ ] 2.2 Reject a naive creation timestamp with a validation error and verify a created page serializes back to the exact template in `tests/domain/test_page.py`.

## 3. Atomic save

- [ ] 3.1 Add `src/cartapacio/infrastructure/atomic_write.py` with `atomic_write_text` using `mkstemp` in the destination directory, `os.fdopen(..., newline="")`, flush, `os.fsync`, optional mode preservation, and `os.replace`; verify new-file creation and replacement of existing content in `tests/integration/test_atomic_write.py`.
- [ ] 3.2 Add failure cleanup: monkeypatch `os.replace` to raise and verify the previous destination is unchanged and the temporary file is gone in `tests/integration/test_atomic_write.py`.
- [ ] 3.3 Verify the temporary file is created beside the destination and that an existing file keeps its mode after replacement in `tests/integration/test_atomic_write.py`.

## 4. Integration verification

- [ ] 4.1 Extend `tests/domain/test_import_boundary.py` to import `cartapacio.domain.page` and `cartapacio.infrastructure.atomic_write` in the GTK-free subprocess and verify they do not load `gi`.
- [ ] 4.2 Run `hatch check` and verify Ruff and Pyrefly report no errors or warnings.
- [ ] 4.3 Run `hatch test --cover` and verify the suite passes with the 90% coverage gate met.
- [ ] 4.4 Run `openspec validate add-page-document-model --strict` and verify the change is valid.

## Workflow follow-up

- Review the page model and save API with the user.
- Archive the change after review and verification are accepted.
- Update `tmp/cartapacio-masterplan.md` with the archived change number and the next change.
