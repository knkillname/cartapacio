# Proposal

## Why

Cartapacio's existing lint configuration limits formatting and Clippy diagnostics but does not cap the physical size of Rust source files. Large files such as the shell and notebook modules make navigation, review, and isolated testing harder, and the repository has no automated check to prevent further growth.

## What Changes

- Add an integration test lint at `tests/source_file_length.rs` that walks repository Rust source files and fails when any file exceeds 1000 lines.
- Report every offending file path and line count in the assertion message, ignoring `.git/`, `target/`, and local `tmp/` scratch directories.
- Split overlength modules into cohesive child modules (`src/app/`, `src/notebook/`, and extracted test modules) without changing behavior or the public library API.
- Document the 1000-line rule in `README.md` and `AGENTS.md`, and add the requirement to the `app-shell` specification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-shell`: add a strict static-analysis requirement that every repository Rust source file stays at or below 1000 lines and that `cargo test` reports each violation.

## Impact

- Adds `tests/source_file_length.rs`.
- Refactors `src/app.rs`, `src/notebook.rs`, and `src/links.rs` into smaller modules and test files with unchanged behavior.
- Updates `README.md`, `AGENTS.md`, and `openspec/specs/app-shell/spec.md`.
- No dependency, file-format, preference, or runtime behavior changes.

## Design overview

```mermaid
flowchart LR
  subgraph Lint["Line-budget lint"]
    Test["Integration test\nrust_sources_stay_within_line_limit"]
    Walker["Recursive Rust file walker\nskips .git, target, tmp"]
    Reporter["Violation formatter\npath + line count"]
  end
  subgraph Sources["Repository modules"]
    App["src/app.rs\nwidgets / connections / pages / shell"]
    Notebook["src/notebook.rs\nmanage / paths / tests"]
    Links["src/links.rs\nimplementation + tests module"]
  end
  Test --> Walker --> Sources
  Walker --> Reporter
```

The lint has one responsibility—measuring repository Rust files against a single constant—so it is easy to test and maintain (SOLID). It reuses one recursive walker and one violation formatter instead of duplicating checks per directory (DRY). A synchronous standard-library test keeps the rule dependency-free and automatically part of `cargo test` (KISS).
