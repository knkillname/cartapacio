# Tasks

## 1. Runtime and tooling

- [x] 1.1 Implement `src/core/i18n` runtime, positional formatter, safe plural-forms evaluator, locale normalization, and mnemonic helper/allocation; add focused tests including a multi-category plural fixture.
- [x] 1.2 Implement `scripts/i18n.mjs` and `scripts/i18n.sh` with check/extract/compile/desktop commands, add `POTFILES`, and add tooling tests for valid/invalid catalogs, extraction, compilation output, and desktop generation.

## 2. Documentation update

- [x] 2.1 Record i18n runtime/tooling implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Consolidate placeholder/PO string helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
