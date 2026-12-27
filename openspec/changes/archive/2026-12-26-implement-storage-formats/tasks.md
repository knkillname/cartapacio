# Tasks

## 1. Storage format core

- [x] 1.1 Implement `src/core/storage/codec.ts` percent path/byte codec and FNV-1a helpers with tests.
- [x] 1.2 Implement preferences/state parsers, serializers, migrations, and recent/prune helpers with golden fixture tests.
- [x] 1.3 Implement recovery snapshot and trash metadata serializers/parsers/restore plan helpers with golden fixture tests.

## 2. Documentation update

- [x] 2.1 Record storage format implementation in `docs/development/platform-spikes.md`, refresh timestamp, and verify docs tests.

## 3. Refactor

- [x] 3.1 Consolidate shared storage timestamp/boolean parsing helpers and verify with `scripts/verify.sh` and `openspec validate --all --strict`.
