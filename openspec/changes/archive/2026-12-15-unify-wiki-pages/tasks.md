# Tasks

## 1. Unified page model and lazy drafts

- [x] 1.1 In `src/notebook.rs`, add the shared page path helpers and replace `Section`/`NoteEntry` with a unified `Page` tree (`name`, `base_path`, `has_content_file`, `subpages`), merging same-stem folders and `.md` files and emitting implicit pages for directories without `.md`; verify updated scanner tests cover merging, implicit pages, nested order, ignored entries, and symlinks via `cargo test notebook`.
- [x] 1.2 In `src/note.rs`, add draft construction/first-save support so an implicit page gets managed `created`/`updated` timestamps on first save and a failed first save leaves no file; verify new unit tests pass with `cargo test note`.
- [x] 1.3 Update notebook consumers (`src/tasks.rs`, `src/journal.rs`, `src/lib.rs` docs/examples) and `Notebook::has_pages` to the unified page API; verify `cargo test` passes for tasks and journal tests.

## 2. Page subtree mutations and undo

- [x] 2.1 Update note/folder creation in `src/notebook.rs` so page collisions include both `.md` files and same-stem folders, nested creation creates implicit intermediate pages, and `New Folder…` creates directory-only pages; verify tests for collisions, nested pages, and implicit folder creation pass with `cargo test notebook`.
- [x] 2.2 Implement subtree-aware page rename and move with staged temp paths and rollback, destination folder creation for leaf destination pages, and rejection of descendant moves; verify tests cover leaf and subtree rename/move, implicit page rename, collisions, rollback, and descendant rejection with `cargo test notebook`.
- [x] 2.3 Implement subtree delete snapshots and undo restoration for content files, folders, and files, rejecting unsafe special entries and occupied restore paths without overwriting; verify tests cover subtree delete, exact undo restoration, conflicts, and failure cleanup with `cargo test notebook`.
- [x] 2.4 Add tested notebook path-remapping helpers for open-page and history paths after ancestor rename/move and helper page-lookup validation; verify tests cover descendant path remapping and missing/descendant checks with `cargo test notebook`.

## 3. Link resolution and subtree rewriting

- [x] 3.1 Update `resolve_link` in `src/links.rs` to accept implicit directory pages when the sibling `.md` file is absent while preserving missing/escaping/symlink behavior; verify resolver tests cover implicit pages and invalid targets with `cargo test links`.
- [x] 3.2 Generalize `rewrite_links` to accept a page subtree old->new path mapping, rewrite page and descendant destinations while preserving bytes and skipping the moved page's own content file; verify tests cover leaf, parent/descendant, descendant ancestor links, implicit parent rename, unrelated links, and rewrite failures with `cargo test links`.
- [x] 3.3 Update rustdoc in `src/links.rs` and doctests for page paths and implicit targets; verify `RUSTDOCFLAGS="-D warnings" cargo test --doc` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` pass.

## 4. Unified sidebar and draft editor

- [x] 4.1 In `src/app/sidebar.rs`, replace Section/Note row kinds with one activatable page row kind and consistent page iconography, update active-row matching and row-to-base-path mapping, and update sidebar unit tests; verify `cargo test sidebar` and `cargo test app` pass.
- [x] 4.2 In `src/app.rs`, model an open page with base path, logical path, and draft state; open implicit pages as unmodified drafts in edit mode, keep Save/Ctrl+S disabled while unmodified, compare editor buffer to baseline for dirty state, and create the `.md` file only on first save; verify unit tests for dirty comparison plus manual GUI draft save/discard/cancel behavior.
- [x] 4.3 Remove the Empty Folder placeholder and folder-selected special cases, update notebook/empty/selection placeholders to page semantics, and make New Note target the active page's subpage folder or root; verify updated UI helper tests and manual GUI checks show no folder placeholder and correct new-note placement.
- [x] 4.4 Open pages by page base/logical path throughout navigation, preview links, history, journal, and task source navigation so implicit drafts and saved pages share one flow; verify manual GUI checks for implicit page link, journal, and task navigation plus `cargo test`.

## 5. Unified page management UI

- [x] 5.1 Replace sidebar note/folder context menus with the unified page context menu (`New Note in Folder…`, `Rename…`, `Move…`, `Delete`) and make header Note Menu actions work for implicit directory pages; verify existing/new UI helper tests and manual keyboard/pointer menu checks.
- [x] 5.2 Update rename and move dialogs to target page bases, list all pages plus root as move destinations, show inline errors for collisions/descendant moves, and handle open-page/history updates when an ancestor page is renamed or moved; verify manual GUI flows and `cargo test`.
- [x] 5.3 Update delete flow and undo toast to use subtree snapshots, close an open descendant when its subtree is deleted, and restore the full page subtree on Undo with toast feedback on conflicts; verify manual GUI delete/undo checks and `cargo test`.
- [x] 5.4 Update management rustdoc/inline comments and error messages for page subtree behavior; verify `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` passes.

## 6. Documentation and integration verification

- [x] 6.1 Update `README.md` to document folder-note layout, implicit directory pages, lazy draft saving, content-based dirty state, unified page context menus, and subtree rename/move/delete/undo; verify documentation matches manual UI behavior.
- [x] 6.2 Perform manual GUI verification with a temporary notebook using `GSK_RENDERER=cairo cargo run` for nested folder/file merge, implicit page editing/saving/discarding/reverting, ancestor rename/move/delete with open descendant, link following/rewriting, journal, and tasks views; record observable results in the change review.
- [x] 6.3 Run the full verification gate (`cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, `openspec validate --all --strict`) and verify all commands exit 0.

## 7. Refactoring

- [x] 7.1 Refactor the unified page path, sidebar, editor draft, mutation, and link-rewrite code to simplify duplicated page-path logic without altering specified behavior, then re-run the strict verification gate and verify all commands exit 0.
