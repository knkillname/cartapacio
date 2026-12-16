# Tasks

## 1. Documentation cartapacio

- [x] 1.1 Create the `docs/` Cartapacio notebook with pages `home.md`, `installation.md`, `user-guide.md` plus feature subpages, `note-format.md`, `development.md` plus contributor subpages, and `collaborating.md`, including YAML front matter (`title`, `created`, `updated`, section `tags`), leading matching H1 headings, and relative `.md` internal links; verify the folder tree matches the Cartapacio folder-note layout and pages cover all moved README content.
- [x] 1.2 Move detailed installation, usage, note-format, development, capability/plugin authoring, and collaboration guidance from `README.md` into the corresponding `docs/` pages, keeping `README.md` concise with the overview, one-line install command, links to the documentation notebook and main pages, `CHANGELOG.md`, and `LICENSE`; verify none of the moved detailed sections remain duplicated in `README.md`.
- [x] 1.3 Update `openspec/specs/release-installer/spec.md` references through the change delta so installation and changelog guidance lives in `docs/installation.md` while `README.md` links to it; verify the delta covers the complete modified requirements and `openspec validate --all --strict` passes.
- [x] 1.4 Add self-demonstrating examples to the feature pages: inline and display LaTeX formulas in `docs/user-guide/latex-math.md`, a fenced Mermaid diagram in `docs/user-guide/mermaid-diagrams.md`, Markdown task items in `docs/user-guide/tasks.md`, and live-behavior cues in `docs/user-guide/table-of-contents.md`, `docs/user-guide/page-information.md`, and `docs/user-guide/preferences-and-plugins.md`; verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.

## 2. Validation and contributor workflow

- [x] 2.1 Add `tests/docs_cartapacio.rs` to scan `docs/` as a notebook, load every page, verify non-empty `title`, `created`, and `updated` front matter and a leading H1 matching the title, and resolve every internal `.md` link through the core link resolver; verify `cargo test --test docs_cartapacio` passes and that a deliberately broken temporary link or heading would fail the assertions.
- [x] 2.2 Update `openspec/config.yaml` (`rules.tasks` and apply guidance) and `AGENTS.md` to require every OpenSpec change task list to include a final documentation cartapacio update task before the refactoring task, leaving pages unchanged only when the task records that there is no documentation impact; verify `openspec validate --all --strict` passes and the rule text is present in both files.
- [x] 2.3 Document the per-change documentation rule, cartapacio layout, and validation command in `docs/development/openspec-workflow.md` and `docs/collaborating.md`; verify those pages link to the relevant docs pages and the documentation test still passes.

## 3. Verification and final documentation update

- [x] 3.1 Run the strict verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify every command exits 0.
- [x] 3.2 Review the documentation cartapacio as a final task: update any `docs/` page affected by the completed change, refresh its `updated` timestamp, verify every page link resolves with `cargo test --test docs_cartapacio`, and record that no additional documentation page updates are required if none apply.

## 4. Refactoring

- [x] 4.1 Refactor the documentation validation test helpers and any changed configuration or documentation structure to remove duplication and keep them simple without altering specified behavior, then re-run the strict verification gate and verify every command exits 0.
