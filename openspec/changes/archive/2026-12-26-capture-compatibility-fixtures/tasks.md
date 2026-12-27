# Tasks

## 1. Fixture capture

- [x] 1.1 Add `scripts/capture-fixtures.mjs` reading the Rust backup docs/source to generate note, config, storage, recovery, trash, and test-inventory fixtures under `tests/fixtures/`.
- [x] 1.2 Generate and commit the fixture corpus; add `tests/fixtures.test.ts` validating fixture presence, note markers, storage headers, and the 561-test inventory count.

## 2. Documentation update

- [x] 2.1 Update `docs/development/verification.md` to mention golden fixtures and refresh its `updated` timestamp; verify the docs notebook test.

## 3. Refactor

- [x] 3.1 Deduplicate fixture serialization helpers in the capture script and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
