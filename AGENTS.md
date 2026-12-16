# AGENTS.md

## Project

Cartapacio is a Rust desktop app for Ubuntu 26.04 built with GTK4 and libadwaita. It is developed inside an Ubuntu 26.04 devcontainer that exposes the host Wayland/D-Bus session.

- Entrypoint: `src/main.rs` (binary target `cartapacio` plus `src/lib.rs` core library, edition 2024).
- Keep UI-independent logic in `src/lib.rs` modules with unit tests; GTK UI code lives in `src/app.rs`.
- Project documentation lives in `docs/` as a Cartapacio notebook; keep `README.md` as a concise entry point linking to it, and keep documentation pages' front matter, headings, timestamps, and relative links current. `tests/docs_cartapacio.rs` validates the notebook.
- Optional Markdown capabilities live in `src/capabilities/` behind the compile-time `Capability` registry in `src/capabilities/mod.rs`; core capability modules never depend on GTK. Preferences persist outside notebooks in `src/preferences.rs`.
- Dependencies are intentionally loose (`gtk4 = "0.11"`, `libadwaita = "0.9"`) and must link dynamically against Ubuntu 26.04 system libraries.
- Do not version lock files (`Cargo.lock`, `.devcontainer/devcontainer-lock.json`); they are generated during builds and ignored. Keep version requirements loose when adding dependencies.

## Verification

Run these before finishing any change; all must exit 0:

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build
RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items
openspec validate --all --strict
```

Automated unit tests live alongside the core library and UI helpers; `cargo test` also runs doc examples as doctests (`cargo test --doc` runs only doctests). `cargo test` includes `tests/source_file_length.rs`, a repository-wide lint that fails when any Rust source file exceeds 1000 lines (excluding `.git/`, `target/`, and local `tmp/` scratch). Visual verification uses `cargo run` on the host desktop; without `/dev/dri`, fall back to `GSK_RENDERER=cairo`.

To browse API documentation locally, run `cargo doc --no-deps --document-private-items --open`. The warning-free check above treats rustdoc warnings and broken intra-doc links as errors.

## Conventions

- Strict lints are enforced in `Cargo.toml` (`unsafe_code = "forbid"`; Clippy `all`, `pedantic`, and `nursery` set to `deny`) and formatting in `rustfmt.toml` (edition 2024, Unix newlines). `missing_docs` is enabled for the library crate, with a narrow allowance on test-only support code.
- All repository content must be written in English (code, docs, configs, OpenSpec artifacts). Only conversation with the user may be in Spanish.
- Document code with rustdoc comments: use `//!` overviews for the crate root and every module, `///` documentation on public library items and their fields, and concise doc or inline comments for non-trivial internal algorithms, invariants, and GTK/accessibility constraints. Include runnable doc examples for representative core library workflows.
- UI code uses `gtk4` and `libadwaita` directly without Relm4 or Blueprint.
- Follow the GNOME Human Interface Guidelines for all UI work.

## OpenSpec

- Active changes live under `openspec/changes/` (see `openspec list`). Keep their artifacts coherent with implementation changes; validate with `openspec validate --all --strict`.
- Per `openspec/config.yaml`, proposals must include Mermaid UML diagrams applying SOLID/DRY/KISS, and every task list must include a final documentation update task before ending with a refactoring task verified by the strict checks.
- Every change's final documentation task must update the relevant `docs/` cartapacio pages (refreshing `updated` timestamps and relative links) or explicitly record that no documentation page update is required.
- OpenSpec workflow skills and the `interview` skill are available under `.agents/skills/`.

## Devcontainer Notes

- `.devcontainer/devcontainer.json` builds `.devcontainer/Dockerfile`, mounts `${localEnv:XDG_RUNTIME_DIR}` at `/run/user/1000` with Wayland, X11, and D-Bus environment variables, and mounts `${localEnv:HOME}` at the same path so host file-chooser portal paths work inside the container.
- `runArgs` includes `--security-opt apparmor=unconfined` to allow host D-Bus access; this is intentional for trusted local development.
- The Rust feature in `devcontainer.json` uses the major tag `ghcr.io/devcontainers/features/rust:1`; Dependabot updates the devcontainers ecosystem weekly.
