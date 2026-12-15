# Design

## Context

See `proposal.md` for motivation and `specs/code-documentation/spec.md` for requirements. Cartapacio is a Rust 2024 application with a library crate (`src/lib.rs`) containing UI-independent modules and a binary crate (`src/main.rs` plus `src/app.rs` and `src/app/`) containing GTK4/libadwaita UI code. Strict Clippy lints (`all`, `pedantic`, `nursery` denied) and `unsafe_code = "forbid"` already apply to all targets. Existing documentation is limited to a few fallible public functions that satisfy Clippy's `missing_errors_doc` lint; module overviews, structs, fields, private algorithms, and the crate root are undocumented. Rustdoc and doctests are available through the existing Cargo toolchain with no new dependencies.

## Goals / Non-Goals

**Goals:**

- Establish a durable in-source documentation convention for the crate root, every module, public API items, and non-trivial private algorithms.
- Add representative runnable examples for core library workflows.
- Enforce documentation coverage for public library items and warning-free rustdoc builds in the existing verification workflow.
- Keep the documentation commands discoverable in `README.md` and `AGENTS.md`.

**Non-Goals:**

- Publishing Cartapacio to crates.io or docs.rs.
- Introducing mdBook, a standalone documentation site, or diagram tooling.
- Changing runtime behavior, public API signatures, or the note format.
- Documenting trivial GTK builder code line by line where the widget tree is self-evident.

## Decisions

### Documentation format and placement

- Add crate-level `//!` documentation in `src/lib.rs` describing the library's role and linking modules with intra-doc links.
- Add `//!` module overviews at the top of every library module and every UI submodule, stating responsibility, inputs/outputs, invariants, and algorithm outlines where useful.
- Use `///` on all public library items and their fields, plus non-public types, helpers, and algorithm steps whose intent is not obvious from naming. Follow rustdoc conventions with `# Arguments`, `# Errors`, `# Panics`, and `# Examples` sections only when they add information; Rustdoc headings render consistently and Clippy expects `# Errors`/`# Panics` for applicable public functions.
- Use `//` inline comments sparingly inside complex algorithms to explain *why* a step exists, ordering constraints, and offset/byte assumptions (for example Markdown span ranges, percent-encoded state paths, front-matter boundaries, and sidebar row resolution).
- Keep UI documentation focused on GTK-specific invariants and accessibility behavior rather than restating method names.

Alternative considered: maintaining a separate Markdown developer guide. It duplicates knowledge from source and drifts; in-source rustdoc is checked by the compiler/rustdoc and stays next to implementation.

### Doctests for representative workflows

Add runnable examples in doc comments for a small set of stable core operations, including note creation/serialization, task extraction, internal link resolution, and state path resolution. Examples must be self-contained, assert observable outputs, and avoid filesystem or GUI setup unless required.

- `cargo test` runs doctests as part of the existing test suite; no extra test runner is needed.
- Prefer examples that use only the public library API and deterministic inputs so they work in CI/container environments.
- Do not force examples onto every function; complex file-system operations and GTK functions are documented with prose instead.

Alternative considered: adding integration tests only. Doctests keep examples next to documentation and verify that examples stay compilable, which directly satisfies the executable documentation requirement.

### Lint enforcement and verification commands

- Enable `missing_docs` for the library crate (via crate-level lint or Cargo lint configuration) so undocumented public items fail the strict `cargo clippy --all-targets --all-features -- -D warnings` verification. Add a targeted allowance only for test-only support code if needed.
- Add a rustdoc verification command to the project workflow: `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`. `--document-private-items` is essential because this is an application whose modules and UI helpers are internal, and `-D warnings` catches broken intra-doc links and rustdoc warnings.
- Keep `cargo test` as the doctest runner; document `cargo test --doc` as a focused option if useful.
- Document the build/open command (`cargo doc --no-deps --document-private-items --open`) and the warning-free check in `README.md` under Development and in `AGENTS.md` Verification.

Alternative considered: requiring `cargo doc` in every local edit cycle. Too slow/noisy for normal development; the warning-free check belongs in the verification suite while `--open` is the developer lookup command.

### Documentation scope by module

- Core modules (`note`, `notebook`, `markdown`, `preview`, `links`, `tasks`, `journal`, `state`) receive complete module overviews, type/field docs, and algorithm explanations.
- The binary entry point and UI modules (`src/main.rs`, `src/app.rs`, `src/app/*.rs`) receive module overviews and comments for state machines, callbacks, and accessibility helpers without exhaustive doc comments on every GTK widget construction line.
- Existing docs are retained and expanded rather than replaced wholesale; wording stays in English per repository policy.

## Risks / Trade-offs

- [Documentation drifts from implementation over time] → Keep docs next to code, enforce `missing_docs`, and run warning-free rustdoc and doctests in the strict verification suite.
- [New `missing_docs` lint breaks builds on test-only or generated public items] → Add minimal targeted allowance for `test_support` or document the helper items; avoid crate-wide allowances.
- [Doctests require GTK or filesystem setup and become flaky] → Restrict doctests to deterministic pure core APIs and use prose for IO/UI functions.
- [`cargo doc --document-private-items` increases output volume and warning surface] → Accept as intentional for an application; fix broken links and document private module overviews as part of this change.
- [Rustdoc warnings from dependencies] → Use `--no-deps` so only Cartapacio's documentation is checked.

## Migration Plan

No runtime migration is needed. Land documentation, lint configuration, workflow docs, and doctests together, then validate with the full strict verification suite including the new rustdoc command. Rollback is a normal revert of documentation and configuration files with no user-data impact.
