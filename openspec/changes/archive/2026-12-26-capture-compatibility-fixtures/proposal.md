# Proposal

## Why

The rewrite must preserve observable file formats and edge behavior from the Rust reference. Capturing golden fixtures and a test inventory while the reference source tree is available prevents accidental regressions in YAML front matter, TOML format-preserving edits, XDG storage formats, recovery snapshots, trash metadata, search ranking, and link rewrites.

## What Changes

- Add a reproducible capture script that reads `../cartapacio.bak` and writes committed fixtures under `tests/fixtures/`.
- Capture representative note, config, preferences, state, recovery snapshot, trash metadata, and Rust test-inventory fixtures.
- Add a Vitest smoke test validating the committed fixture corpus.

No specification behavior changes.
