# AGENTS.md

## Project

Cartapacio is a Rust desktop app for Ubuntu 26.04 built with GTK4 and libadwaita. It is developed inside an Ubuntu 26.04 devcontainer that exposes the host Wayland/D-Bus session.

- Entrypoint: `src/main.rs` (binary target `cartapacio` plus `src/lib.rs` core library, edition 2024).
- Keep UI-independent logic in `src/lib.rs` domain modules with unit tests; GTK UI code lives in `src/app/`. Follow the Source organization criteria below when adding, moving, or splitting source files.
- Project documentation lives in `docs/` as a Cartapacio notebook; keep `README.md` as a concise entry point linking to it, and keep documentation pages' front matter, headings, timestamps, and relative links current. `tests/docs_cartapacio.rs` validates the notebook.
- Optional Markdown capabilities live in `src/capabilities/<capability>/` behind the compile-time `Capability` registry in `src/capabilities/mod.rs`; core capability modules never depend on GTK. Shell plugins live in `src/plugins/<plugin>/` behind the registry in `src/plugins/mod.rs`, with GTK integration under `src/app/plugins/<plugin>/`. Preferences persist outside notebooks in `src/storage/preferences.rs` and window/notebook state in `src/storage/state.rs`.
- Dependencies are intentionally loose (`gtk4 = "0.11"`, `libadwaita = "0.9"`) and must link dynamically against Ubuntu 26.04 system libraries.
- Do not version lock files (`Cargo.lock`, `.devcontainer/devcontainer-lock.json`); they are generated during builds and ignored. Keep version requirements loose when adding dependencies.

## Source organization

Keep `src/` organized by domain, not by file type or layer, with these criteria:

- The `src/` root contains only crate entrypoints (`lib.rs`, `main.rs`) and test-only `test_support.rs`. Add new library code inside an existing domain directory; create a new domain directory only for a genuinely new responsibility.
- Domain directories:
  - `src/document/`: Markdown parsing (`markdown`), note file codec and front matter (`note`), preview rendering (`preview`), and SVG rasterization (`svg`).
  - `src/notebook/`: notebook scanning and page management plus `config/` (`cartapacio.toml`), `settings/` (effective settings), `initial_page.rs`, `journal.rs`, `links/`, and `tasks.rs`.
  - `src/storage/`: app-wide persistence outside notebooks (`preferences.rs`, `state.rs`).
  - `src/theme/`: UI-independent Read-view typography, color, and palette tokens.
  - `src/capabilities/<capability>/`: one directory per Markdown capability with `mod.rs`, optional renderer/helper modules, and `tests.rs`.
  - `src/plugins/<plugin>/`: one directory per shell plugin core; its GTK integration mirrors it under `src/app/plugins/<plugin>/`.
  - `src/app/`: GTK4/libadwaita UI only; modal dialogs live under `src/app/dialogs/` (multi-file dialogs as directories with `mod.rs`).
- Modules with child files use a directory with `mod.rs`; never keep a sibling `foo.rs` plus `foo/` pair. Keep module and file names short and role-specific: avoid redundant layer words (`_ui`, `_view`, `read_view_style`-style names) and do not duplicate a domain module name at another layer without a clear path distinction.
- Keep UI-independent modules free of GTK types; `app/` consumes core modules, never the reverse.
- Split files by responsibility to keep every Rust source file within the 1000-line limit. Multi-file modules keep tests in a sibling `tests.rs`; single-file modules may keep focused inline test modules.
- When adding or moving a module, update its parent `mod.rs`, crate and module rustdoc links, and the affected documentation pages. Every library module starts with a `//!` overview.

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
