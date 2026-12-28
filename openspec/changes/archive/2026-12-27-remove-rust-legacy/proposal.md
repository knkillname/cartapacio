# Proposal

## Why

The TypeScript rewrite still carries terminology, requirements, tooling, and runtime dependency handling inherited from the former Rust/GTK4 implementation. These leftovers misdescribe the current Electron/Vue application, add dead installer and packaging behavior, retain a Rust test inventory and capture script that no longer serve the project, and leave stale Rust-era scenarios in the specification set.

## What Changes

- Remove stale Rust/GTK4/libadwaita wording and requirements from current specifications: `code-documentation`, `app-shell`, `release-installer`, `reading-themes`, `markdown-capabilities`, `development-environment`, and `debian-packaging`.
- Remove the installer's automatic `libgtk-4-1` / `libadwaita-1-0` runtime dependency check, its `--no-install-deps` option, and the corresponding installer documentation and translation strings.
- Remove those unused GTK4/libadwaita packages from Debian dependency declarations, CI/devcontainer setup, and tests; declare Electron's actual GTK 3 runtime dependency instead.
- Delete the Rust test-inventory fixture and the one-off Rust reference capture script, and refresh the sample fixture note text to describe the current TypeScript stack.
- Keep golden on-disk format compatibility fixtures, historical archived changes, and the changelog unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: rename the source-label limit requirement and remove Rust/GTK wording from the application identity and runtime requirements.
- `code-documentation`: replace Rust crate/doctest/rustdoc terms with TypeScript module, example-test, and TypeDoc terminology.
- `release-installer`: remove automatic GTK4/libadwaita dependency installation, remove the `--no-install-deps` option, update failure scenarios, and use `package.json` as the version source.
- `markdown-capabilities`: describe the capability-module purity rule in terms of Electron/Vue/DOM rather than GTK.
- `development-environment`: remove the system GTK icon-theme wording.
- `debian-packaging`: describe Electron's GTK 3 runtime dependencies instead of GTK4/libadwaita compatibility packages.

## Impact

- Specifications and scenario coverage manifest/denominator; installer script, `scripts/build-deb.sh`, workflows, devcontainer, and translation catalogs; release packaging/readiness tests; installation/API/scenario documentation; `tests/fixtures.test.ts` and fixture files; removal of `scripts/capture-fixtures.mjs` and `tests/fixtures/rust-test-inventory.json`.
- No note, notebook configuration, preference, state, recovery, or trash persistence format changes.
