# Tasks

## 1. Note marker and codec

- [x] 1.1 Add front-matter marker validation and a header-only inspection API in `src/document/note.rs` for `mime: application/x-cartapacio-note`, keep managed metadata preservation, and make non-marker or malformed files non-notes; add unit tests and doctests covering marker writes, valid loads, missing/different markers, malformed YAML, and unknown-field preservation, verified by `cargo test document::note` and `cargo test --doc`.
- [x] 1.2 Update note codec error handling and rustdoc so non-notes are never overwritten and marker-valid serialization is canonical; verify with `cargo test document::note` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`.

## 2. Notebook discovery and bundles

- [x] 2.1 Rework `src/notebook/mod.rs` scanning so only marker-valid `.md` files define pages, `X/` is the page bundle with recursive subpages/assets, asset-only directories are transparent and unowned files are excluded, and intermediate directories containing pages become pending pages; add scanning tests for bundles, nested assets, non-Cartapacio Markdown, pending pages, symlinks/hidden/ignored folders, verified by `cargo test notebook::tests`.
- [x] 2.2 Add the UI-independent page resource/ownership helpers or `src/notebook/resources/` module with deterministic asset listing, bundle-relative paths, and collision-safe name selection; add unit tests and doctests and verify with `cargo test notebook`.
- [x] 2.3 Update initial-page resolution, journal/settings template handling, and ignored-folder filtering to require marker-valid pages, support pending drafts without writing, reject non-note target collisions, and exclude ignored resources; add/update tests in `src/notebook/initial_page.rs`, `src/notebook/settings/`, `src/notebook/journal.rs`, and `src/notebook/config/`, verified by `cargo test notebook`.
- [x] 2.4 Extend page management in `src/notebook/manage.rs` so rename, move, delete, undo, and collision checks operate on pending directories and complete bundles including assets; add tests for asset-bearing renames/moves/deletes/restores and pending page mutations, verified by `cargo test notebook::tests`.

## 3. Link classification, broken states, and rewrites

- [x] 3.1 Extend `src/notebook/links/mod.rs` with one classifier returning presentation state and action for available pages, pending pages, missing `.md` drafts, assets (including non-marker `.md`), external links, escaping/ignored paths, and missing assets; add tests and doctests and verify with `cargo test notebook::links`.
- [x] 3.2 Add a UI-independent link-state abstraction and broken-link presentation to `src/document/preview.rs`, add contrast-checked broken-link color tokens and non-color underline styling in `src/theme/` and `src/app/read_view.rs`, update click/keyboard dispatch for drafts, OS asset handlers, and broken-link errors, and add theme/preview/read-view tests; verify with `cargo test theme` and `cargo test document::preview` plus targeted app tests.
- [x] 3.3 Extend link rewriting to rewrite asset destinations under moved page bundles (including the moved page's own body) and asset renames, sharing the existing destination-range rewriting machinery; add tests for page moves/renames, nested assets, renamed assets, unrelated links, and rewrite failures, verified by `cargo test notebook::links`.

## 4. Explicit saving, drafts, and page surfaces

- [x] 4.1 Remove debounce autosave from `src/app/` and replace it with explicit saving on Done, `Ctrl+S`, navigation, window close, and quit (leaving equivalent to Done), keeping unmodified pages untouched and save failures on the Retry banner; update shell/editor tests and verify with `cargo test app`.
- [x] 4.2 Implement in-memory drafts for pending pages and missing-link pages with directory-name or link-label/destination-stem titles, safe source-less path validation, missing parent creation and cleanup on failure, marker-valid materialization on explicit save, and Reload/selection behavior after saving; add unit and app-helper tests and verify with `cargo test notebook` and `cargo test app`.
- [x] 4.3 Update `Page Information`, `Properties`, and sidebar/placeholder/sidebar-state behavior for pending pages, marker-valid pages, non-note skipping, and pending-draft page facts; add/update tests in `src/capabilities/page_information/`, `src/app/dialogs/`, `src/app/sidebar.rs`, and `src/app/tests.rs`, verified by `cargo test capabilities::page_information` and `cargo test app`.

## 5. Resource Explorer and native image rendering

- [x] 5.1 Implement resource operations in `src/notebook/resources/` (or an existing domain module split to stay under 1000 lines): Add copy with collision-safe names, rename with path validation and link rewrites, delete with exact-byte snapshot, restore with conflict checks, and pending-page materialization; add unit tests and doctests and verify with `cargo test notebook::resources` and `cargo test --doc`.
- [x] 5.2 Add the temporary `Resources` page mode, header toggle, view-mode/navigation behavior, Edit interaction, sidebar pending-page rows, and Contents/F9 hiding with transient `toc_open` preservation; add shell/header/TOC tests and verify with `cargo test app` and `cargo test capabilities::toc`.
- [x] 5.3 Build the Resource Explorer UI under `src/app/resources/` using HIG grid/list views, thumbnails for supported images, symbolic icons for others, accessible names/keyboard/context-menu operations, empty-state `AdwStatusPage` with `Add…`, rename dialog/validation, delete Undo toast, grid/list controls, and OS default-handler activation with toast failures; add helper tests and perform manual GTK verification, verified by `cargo test app` and targeted manual checks.
- [x] 5.4 Add declarative image-asset preview elements in `src/document/preview.rs` and render relative PNG/JPEG/GIF/SVG/WebP images in `src/app/read_view.rs` through GDK/resvg with content-width fitting, accessible alt labels, async/bounded loading, caching, and safe fallbacks for missing, unsupported, escaping, symlinked, failed, or remote destinations; add document/theme/app read-view tests and verify with `cargo test document::preview`, `cargo test app`, and manual verification of inline images and fallbacks.

## 6. Documentation update

- [x] 6.1 Update `docs/` cartapacio pages for the new behavior: `note-format.md` (marker, bundle layout, no plain Markdown notes), `user-guide/notebooks.md` (pending pages, unmanaged files, save rules), `user-guide/reading-and-editing.md` and `user-guide/managing-pages.md` (explicit Done/Ctrl+S/leaving saving, pending drafts, bundle rename/move/delete), `user-guide/links.md` (asset OS handling, missing-link drafts, broken-link styling), add or update `user-guide` resources documentation, refresh `home.md`/`user-guide.md` links, and update `development/manual-ui-verification.md`; verify by opening/reading the pages and running `cargo test --test docs_cartapacio`.
- [x] 6.2 Add `mime: application/x-cartapacio-note` to every page under `docs/` (including the documentation notebook itself), refresh their `updated` timestamps, and ensure every relative link and front-matter block remains valid; verify with `cargo test --test docs_cartapacio` and a manual scan of `docs/`.

## 7. Refactor and strict verification

- [x] 7.1 Refactor the changed note codec, scanner, resource store, link classifier/rewriter, save lifecycle, theme tokens, and Resource Explorer/read-view integration to remove duplication and simplify control flow without altering specified behavior; verify with `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict`.

## Workflow follow-up

- Archive the change after implementation and strict checks pass, syncing the delta specs into the main specs.
