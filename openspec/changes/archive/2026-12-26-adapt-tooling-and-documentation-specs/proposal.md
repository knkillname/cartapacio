# Proposal

## Why

Cartapacio is being rewritten as one TypeScript codebase with an Electron host and Vue 3 renderer. The imported specifications still require Rust, Cargo, GTK development packages, rustdoc, and Cargo-based verification. Those toolchain requirements must be replaced so contributors and CI can build and verify the rewritten application without Rust.

## What Changes

- Replace the Rust/GTK development environment requirements with an Ubuntu 26.04 Node.js, Electron, Vue, Playwright, gettext, and Debian packaging toolchain while preserving host desktop display access and strict catalog/package tooling.
- Replace rustdoc/missing-docs/doctest documentation requirements with file-level TSDoc overviews, documented exported items, TypeDoc validation with warnings treated as errors, and executable examples covered by tests.
- Replace the Cargo-based documentation notebook validation test with a TypeScript validation test run by the repository test suite.
- Keep all user-facing documentation notebook content, structure, feature examples, and OpenSpec documentation-task rules unchanged in substance.

## Capabilities

### Modified Capabilities

- `code-documentation`: TypeScript/TSDoc/TypeDoc documentation contract replaces Rust/rustdoc.
- `development-environment`: Node/Electron/Vue toolchain replaces Rust/GTK toolchain while keeping Ubuntu 26.04, host display access, gettext, and Debian tools.
- `project-documentation`: docs notebook validation runs through the TypeScript test suite instead of Cargo.

## Impact

Affects contributor tooling, verification scripts, documentation pages, and future source changes. No user-facing notebook format or behavior changes.
