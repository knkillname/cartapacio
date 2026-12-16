# Design

## Context

The repository enforces `rustfmt`, strict Clippy lints, warning-free rustdoc, and unit tests, but no rule limits individual Rust source file size. `src/app.rs` and `src/notebook.rs` had grown past 2000 lines and included large inline test modules, while `src/links.rs` was just over 1000 lines. Clippy's `too_many_lines` lint only checks functions and does not enforce a per-file maximum.

## Goals / Non-Goals

**Goals:**

- Enforce a 1000-line maximum for every repository `.rs` file through `cargo test`.
- Report every violating file path and exact line count in a single failed assertion.
- Keep the check dependency-free, deterministic, and independent of Git metadata.
- Split existing overlength files into cohesive Rust modules while preserving behavior and public API paths.

**Non-Goals:**

- No attempt to measure logical lines or exclude comments/blank lines.
- No new third-party dependency or custom Cargo subcommand.
- No runtime, persistence, UI, or note-format changes.

## Decisions

### 1. Integration test as the repository lint

Implement `tests/source_file_length.rs` as a standard-library integration test. `cargo test` already runs for every verification pass, so the rule needs no new command or CI wiring. The constant `MAX_LINES = 1000` is the single source of truth, and `source.lines().count()` provides a portable line count including a final line without a trailing newline.

### 2. Walk repository sources while skipping generated directories

The walker starts at `CARGO_MANIFEST_DIR`, does not follow symlinks, and skips `.git`, `target`, and local `tmp` directories. Skipping only those directories avoids build-artifact and local-scratch false positives while still covering `src/`, `tests/`, `build.rs`, and future `examples/` or `benches/` files. Sorting paths before checking keeps failure output deterministic.

### 3. Split modules without changing behavior

- `src/notebook.rs` retains scanning, shared types, and path/display helpers; `src/notebook/manage.rs` owns mutations; `src/notebook/paths.rs` owns validation and folder resolution; `src/notebook/tests.rs` holds tests. Root re-exports preserve `cartapacio::notebook::*` public paths.
- `src/app.rs` retains shared types, startup, and helpers; submodules own widget construction (`widgets.rs`), callback wiring (`connections.rs`), page/navigation workflows (`pages.rs`), and controls/save/persistence methods (`shell.rs`); tests move to `src/app/tests.rs`.
- `src/links.rs` keeps implementation and moves its tests to `src/links/tests.rs`.

Each split follows existing module boundaries and responsibilities, avoiding duplicate implementations and keeping public APIs stable.

## Risks / Trade-offs

- **Existing files exceed the limit** -> Split them in the same change and verify with the new lint plus the full strict suite.
- **Test might scan generated files** -> Skip `.git`, `target`, and `tmp`, and skip symlinked entries.
- **Moving methods between child modules changes visibility** -> Use `pub(super)` for items shared across the app module tree while keeping shell internals private to the binary crate.
- **OpenSpec spec merge duplication** -> Update the main `app-shell` requirement and archive the change with `--skip-specs`, matching the already-updated specification.

## Refactoring

After the split, remove unused imports and dead visibility qualifiers, keep module documentation (`//!`) on new files, and run the full strict verification suite including the new line-budget test.
