# Tasks

## 1. Rewrite model

- [x] 1.1 Add `LinkTargetMap`, `LinkRewrite`, `RewriteResult`, and `LinkRewriter`; verify the value objects validate and the rewriter scans one document.
- [x] 1.2 Implement page destination rewriting with relative and root style, `.md` preservation, and a moved source page; verify each style scenario.
- [x] 1.3 Implement asset and directory rewriting; verify image and directory destinations.

## 2. Preservation and reporting

- [x] 2.1 Preserve fragments, queries, titles, angle brackets, and CRLF bytes; verify only destination bytes change.
- [x] 2.2 Rewrite reference definitions once and leave usages untouched; verify a definition used twice changes once.
- [x] 2.3 Leave broken, external, and unmapped destinations unchanged and report raw HTML as unmanaged; verify each case.
- [x] 2.4 Apply changes in reverse source order; verify multiple links with different destination lengths rewrite correctly.

## 3. Golden coverage

- [x] 3.1 Add a checked-in golden rewrite for the `links` fixture and a golden test; verify every supported form and untouched boundary.
- [x] 3.2 Add a tricky-document test covering CRLF, multiple links, and reference definitions.

## 4. Integration verification

- [x] 4.1 Update the GTK-free import boundary test and verify the rewriter imports without `gi`.
- [x] 4.2 Run `hatch check` and verify zero Ruff and Pyrefly errors.
- [x] 4.3 Run `hatch test --cover` and verify the suite passes with full coverage of the new module.

## Workflow follow-up

- Archive the change after review.
- Reconcile any design wording with the implemented API before archiving.
