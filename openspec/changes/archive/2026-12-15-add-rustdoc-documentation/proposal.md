# Proposal

## Why

Cartapacio has substantial UI-independent logic in `src/lib.rs` modules and GTK plumbing in `src/app.rs` and `src/app/`, but comments are sparse and mostly limited to fallible helpers required by Clippy. Without crate, module, type, field, and algorithm documentation, contributors must reverse-engineer intent from implementation details, and the project has no repeatable `cargo doc` verification step. Rust already ships rustdoc with Cargo, so the gap is a documentation policy and workflow rather than a new toolchain dependency.

## What Changes

- Document the crate root and every module with `//!` overviews that explain responsibilities, boundaries, and algorithms.
- Document public and internal structs, enums, fields, constants, functions, and non-obvious algorithm steps with `///` comments, including error, panic, and argument details where relevant.
- Add runnable rustdoc examples for representative core workflows (note parsing, task extraction, link resolution, and state serialization) that also execute as doctests.
- Enforce rustdoc coverage for public library items with `missing_docs`, while avoiding noisy lint exemptions on test helpers and GTK builder glue.
- Add a rustdoc build check with warnings denied to the documented development workflow, and document the commands in `README.md` and `AGENTS.md`.
- Add `code-documentation` requirements covering documentation content, rustdoc link/doctest correctness, and verification.

## Capabilities

### New Capabilities

- `code-documentation`: Covers the repository's rustdoc documentation requirements, documentation quality checks, and developer commands for building documentation.

### Modified Capabilities

None.

## Impact

- Updates doc comments across `src/lib.rs`, `src/*.rs`, and `src/app.rs` plus `src/app/*.rs` without changing runtime behavior.
- Updates `Cargo.toml` lint configuration if doc lints are configured there, `AGENTS.md`, `README.md`, and the development verification workflow.
- Adds no third-party dependencies; rustdoc and doctests are part of the existing Rust/Cargo toolchain.

## Design Principles

### SOLID: each module owns its contract

```mermaid
flowchart TD
    Crate[src/lib.rs crate docs] --> Modules[Module //! overviews]
    Modules --> Note[note: format and atomic IO]
    Modules --> Notebook[notebook: scan and manage notes]
    Modules --> Markdown[markdown and preview: parsing and rendering]
    Modules --> Links[links: resolution and history]
    Modules --> Tasks[journal, tasks, state]
    Modules --> UI[app: GTK composition and helpers]
    Note --> ItemDocs[Item /// contracts]
    Notebook --> ItemDocs
    Markdown --> ItemDocs
    Links --> ItemDocs
    Tasks --> ItemDocs
    UI --> ItemDocs
```

Each module documents its own responsibility, invariants, and error behavior next to the code it owns. The crate root only links the pieces together, so documentation stays local and changes with the implementation.

### DRY: one source of truth for docs and checks

```mermaid
flowchart LR
    Source[Doc comments next to code] --> Rustdoc[cargo doc]
    Source --> Doctests[cargo test doctests]
    Source --> Links[RUSTDOCFLAGS -D warnings]
    Rustdoc --> HTML[HTML API docs]
    Doctests --> Verified[Verified examples]
    Links --> Verified
    Commands[Documented commands in README and AGENTS] --> Rustdoc
    Commands --> Doctests
    Commands --> Links
```

Documentation, examples, and verification are derived from the same source comments. There is no parallel manual documentation or generated spec to keep in sync, and the README/AGENTS workflow points to the same rustdoc commands used by CI-style checks.

### KISS: use the built-in toolchain

```mermaid
flowchart TB
    Code[Rust source] --> Comments[/// and //! Markdown]
    Comments --> CargoDoc[cargo doc --no-deps --document-private-items]
    Comments --> CargoTest[cargo test --doc]
    Lint[missing_docs lint] --> Code
    CargoDoc --> Check[RUSTDOCFLAGS=-D warnings]
    CargoTest --> Check
```

The change relies on rustdoc, Cargo, and rustc lints already present in the project. It adds no documentation generator, site framework, or build dependency; `mdBook` is only a possible future option if a narrative handbook is needed.
