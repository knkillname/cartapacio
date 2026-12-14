# Tasks

Prerequisites: apply `build-notebook-shell`, `add-note-format`, `add-note-editor`, and `add-note-management` first.

## 1. Link model, resolution, and history

- [ ] 1.1 Extend the strict Markdown document model and parser to expose inline link destinations and body byte ranges without adding CamelCase or bare URL detection; verify unit tests cover detected links and non-link plain text and pass with `cargo test`.
- [ ] 1.2 Implement `src/links.rs` link classification and relative `.md` resolution with lexical normalization and notebook-root containment; verify unit tests cover same-folder, nested, parent, missing, escaping, external, and unsupported destinations and pass with `cargo test`.
- [ ] 1.3 Implement note navigation history push/back/forward behavior and wire Back and Forward header bar buttons at the leading position with accessible names, `Back`/`Forward` tooltips, sensitivity updates, `Alt+←`/`Alt+→` shortcuts, and missing-target toast handling; verify with unit tests and `GSK_RENDERER=cairo cargo run`.

## 2. Accessible preview link activation and documentation

- [ ] 2.1 Wire preview link interaction with single-click and Return activation, pointer cursor on hover, always-underlined link tags, destination tooltips, internal note-opening flow, `gtk::UriLauncher` for `http`/`https`/`mailto`, and short toast errors for missing, escaping, unsupported, or failed targets; verify with `GSK_RENDERER=cairo cargo run` using a sample notebook with internal, nested, external, missing, and CamelCase text, including keyboard-only activation and high-contrast inspection.
- [ ] 2.2 Document supported Markdown link syntax, Return/click activation, Back/Forward shortcuts, destination tooltips, and limitations in `README.md`; verify the documented examples match the unit-tested resolver and running preview.

## 3. Link rewriting on rename and move

- [ ] 3.1 Implement byte-preserving destination rewriting in `src/links.rs`, including relative path recomputation and preservation of labels, titles, and unrelated content; verify unit tests cover rename, move, multiple links, titled links, external/broken links untouched, and unchanged unrelated bytes, and pass with `cargo test`.
- [ ] 3.2 Hook link rewriting into notebook rename and move operations with per-note error reporting and atomic note saves; verify unit tests on temporary notebooks show referencing notes updated on rename/move and failure reporting leaves the failing note unchanged, and pass with `cargo test`.
- [ ] 3.3 Verify the end-to-end rename and move flows in `GSK_RENDERER=cairo cargo run` by following links before and after renaming and moving notes, including through nested folders, checking Back/Forward behavior, and confirming referenced note files contain updated destinations.

## 4. Verification

- [ ] 4.1 Run `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict`, and fix any failures so all commands exit with status code 0.
- [ ] 4.2 Smoke-test the sample notebook in a graphical session with `GSK_RENDERER=cairo cargo run`: activate links by click and Return, inspect underlines and destination tooltips, check Back/Forward controls and shortcuts, trigger toast errors, rename and move linked notes, and verify keyboard-only, high-contrast, large-text, and accessible-name behavior.

## 5. Refactoring

- [ ] 5.1 Refactor the link model, resolver, rewriter, preview interaction, and history state to remove duplication and simplify byte-span handling without altering specified behavior; verify by re-running `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, and `openspec validate --all --strict` with all commands exiting 0.
