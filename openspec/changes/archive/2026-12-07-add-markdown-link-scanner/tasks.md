# Tasks

## 1. Link occurrence model and port

- [x] 1.1 Add `src/cartapacio/domain/link_scanner.py` with `LinkOccurrence`, `LinkStyle`, `LinkKind`, and the `MarkdownLinkScanner` protocol; verify domain tests cover required fields, management state, and span validation.
- [x] 1.2 Add destination splicing to `LinkOccurrence`; verify a test changes only the destination bytes in a CRLF document.

## 2. Source-span scanner

- [x] 2.1 Add `SourceSpanLinkScanner` in `src/cartapacio/infrastructure/markdown_link_scanner.py`; verify inline links and images report destination, span, fragment, title, and raw form.
- [x] 2.2 Add fenced code, indented code, inline code span, and HTML comment masking; verify hidden examples never produce occurrences.
- [x] 2.3 Add reference definitions and label association; verify full, collapsed, and unused definitions behave as specified.
- [x] 2.4 Add raw HTML anchor and image reporting; verify they are marked unmanaged and carry destination spans.
- [x] 2.5 Add angle-bracket destination handling and deterministic occurrence ordering; verify the span excludes brackets and results are ordered by source position.

## 3. Golden coverage

- [x] 3.1 Add a checked-in golden file for the `links` fixture and a golden test; verify the scanner matches every supported and intentionally skipped form.
- [x] 3.2 Add tricky-Markdown tests for indented code, comments, unused definitions, and raw HTML; verify the documented conservative boundaries.

## 4. Integration verification

- [x] 4.1 Update the GTK-free import boundary test and verify the new modules import without `gi`.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes with full coverage of the new modules.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
