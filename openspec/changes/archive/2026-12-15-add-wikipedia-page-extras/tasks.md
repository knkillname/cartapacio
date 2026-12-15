# Tasks

## 1. Core page information computation

- [x] 1.1 Add `src/capabilities/wikipedia.rs` with the `wikipedia-page-extras` descriptor (`Page Information` label, description, default disabled), register it in the capability registry, and define UI-independent section, entry/action, and fact data types compatible with the framework page-extra contract; add unit tests for registry metadata, default-disabled contributions, and enabled section ordering; verify with `cargo test`
- [x] 1.2 Implement internal link extraction and the `What Links Here` and `See Also` computations using `parse_markdown`, `resolve_link`, and notebook-relative paths, including deduplication, title sorting for backlinks, first-appearance ordering for outgoing links, implicit-directory targets, exclusion of self and external/broken/escaping links, and ignoring code-block/inline-code and image destinations; add temp-folder unit tests for all these cases and verify with `cargo test`
- [x] 1.3 Implement `Related Pages` using `Note::tags()` with shared-tag counting, ordering by shared count descending then title, skipping unexpected tags shapes, and implement `Page Facts` with display-title fallback, relative path, tags, managed timestamps, heading count, and body word count; add unit tests for ordering, ties, missing tags, plain Markdown fallback, and malformed/unreadable notes being skipped; verify with `cargo test`
- [x] 1.4 Contribute the capability's collapsible after-body page extra with entries carrying page-navigation actions and refresh behavior from the current notebook snapshot, including graceful degradation when skip errors occur; add unit tests confirming disabled capability contributes nothing, malformed notes are skipped while valid sections render, and no files are written; verify with `cargo test`

## 2. Read view panel and navigation

- [x] 2.1 Render the collapsible `Page Information` panel below the Read page body inside the readable-width clamp through the generic page-extra renderer, showing `What Links Here`, `See Also`, `Related Pages`, and `Page Facts` in order with concise empty states and accessible toggle state; hide the panel in Edit view and when disabled; verify manually with keyboard focus order, Enter/Space activation, Esc/scroll behavior, high contrast, large text, and empty sections
- [x] 2.2 Connect panel entry actions to the existing page-opening flow so sidebar selection, history, and Read/Edit draft behavior match normal navigation, and recompute panel sections when the open page, page content, tags, links, notebook mutations, or capability toggle change; verify manually with backlink/see-also/related navigation, edited links, rename/move, delete/undo, capability toggling, and confirm notebooks gain no files or metadata changes
- [x] 2.3 Document the `Page Information` preference and panel sections, derived-information behavior, refresh semantics, and no-disk-write guarantee in `README.md`; verify documentation matches the implementation

## 3. Integration checks and refactoring

- [x] 3.1 Run the complete strict verification suite (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and manually test a multi-page temp notebook with nested pages, implicit directories, tags, malformed notes, and high contrast/large text, checking panel responsiveness and unchanged notebook files
- [x] 3.2 Refactor page-information computation, link/tag aggregation, panel rendering, and navigation wiring to remove duplication and simplify helpers without changing specified behavior, then re-run all strict checks in `AGENTS.md` including the warning-free rustdoc build and `openspec validate --all --strict`

## Workflow follow-up

- Archive the change after review and verification are complete.
- Verify the archived `wikipedia-page-extras` spec is present under `openspec/specs/` and future page-extra capabilities can use the shared panel contract.
