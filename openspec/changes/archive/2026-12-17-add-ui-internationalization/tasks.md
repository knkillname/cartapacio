# Tasks

## 1. Internationalization foundation

- [x] 1.1 Add the `gettext-rs` dependency with a loose version requirement and create the UI-independent `src/i18n/` module (`mod.rs`, `format.rs`, `tests.rs`) with rustdoc overviews; verify `cargo test` and `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items` pass.
- [x] 1.2 Implement `i18n::init()` (locale configuration, gettext domain binding, `CARTAPACIO_LOCALEDIR` and prefix/development locale-dir resolution) and safe `t`, `tn`, `tf`, and `tnf` helpers plus the pure-Rust positional placeholder formatter; verify unit tests cover fallback resolution, argument reordering, missing arguments without panic, percent escapes, and singular/plural selection.
- [x] 1.3 Initialize localization in `src/main.rs` before building the application, add `*.mo` to `.gitignore`, and verify `cargo build` plus a repository scan showing no `.mo` files or generated desktop entries are tracked.

## 2. Typed domain failures and localized presentation

- [x] 2.1 Introduce the public typed `PathProblem` enum in `src/notebook/`, replace `InvalidPath { reason: String }` with typed problems across `paths.rs`, `resources/mod.rs`, and `journal.rs`, and update constructors/tests; verify `cargo test` covers each variant and that core modules remain free of GTK imports.
- [x] 2.2 Update the application error presentation in `manage`, `resources`, `properties`, and shell save feedback to map `NoteManagementError`/`PathProblem` and runtime failures to complete localized templates without concatenating prefixes or displaying raw domain reasons; verify unit tests check hidden-path, symlink, not-Markdown, and I/O failure messages in English fallback and translated templates.
- [x] 2.3 Localize capability and plugin descriptor labels, descriptions, and availability reasons with `i18n` helpers while keeping descriptor modules GTK-free; verify existing descriptor tests pass and new tests cover a localized descriptor when a catalog is loaded.

## 3. Interface text and locale-aware formatting cleanup

- [x] 3.1 Wrap user-facing strings in `src/app/` (labels, buttons, headings, menus, tooltips, accessible names, dialogs, banners, placeholders, and toasts) with `i18n` helpers, including `src/app/plugins/journal/calendar.rs` and `tasks_explorer`; verify extraction finds the strings and existing UI helper tests still pass.
- [x] 3.2 Replace concatenated messages and count-sensitive strings (`notebook_settings`, `properties`, `calendar`, `read_view/link`, `toc_panel`, `resources`, `initial_page`, and link-update toasts) with complete templates and `ngettext` plural helpers; verify tests cover reordered placeholders and singular/plural selection.
- [x] 3.3 Replace hardcoded calendar month/weekday arrays and string-built day accessible names with GLib locale-aware date formatting, and replace manual byte-size units with `glib::format_size`; verify unit tests keep English fallback behavior and calendar day/accessibility tests pass.
- [x] 3.4 Make mnemonic allocation operate on translated labels with Unicode alphabetic candidates and optional translator `_` markers while keeping accessible names marker-free; verify tests cover accented/non-Latin labels, explicit markers, uniqueness, and labels without usable characters.

## 4. Source-only catalogs and validation tooling

- [x] 4.1 Add `POTFILES`, the catalog extraction/check/compile script, and generate `po/cartapacio.pot` at `po/cartapacio.pot`; verify the script extracts all listed translatable sources, `msgfmt --check` accepts source catalogs, and development compilation writes `.mo` files only under an ignored output directory.
- [x] 4.2 Add an isolated catalog-loading test that compiles a temporary UTF-8 `.po` with `msgfmt` into a temporary directory and verifies a translated message and fallback behavior in a subprocess; verify `cargo test` passes and leaves no `.mo` files in the repository.

## 5. Packaging, installer, and development environment

- [x] 5.1 Add GNU gettext (`xgettext`, `msgfmt`, `msgmerge`) to `.devcontainer/Dockerfile` and verify the tools are on `PATH` inside the container after rebuild or docker build validation.
- [x] 5.2 Replace the committed desktop entry with `packaging/io.github.cartapacio.Cartapacio.desktop.in`, update `.github/workflows/release.yml` to validate catalogs, generate the localized desktop entry with `msgfmt --desktop`, and compile `.po` catalogs into release staging under `share/locale/<locale>/LC_MESSAGES/cartapacio.mo`; verify the packaging commands succeed locally with a temporary staging directory and that release archives contain no source-repository `.mo` files.
- [x] 5.3 Update `install.sh` to install, update, and reinstall the archive's compiled locale tree into `$PREFIX/share/locale` atomically alongside the binary, desktop entry, and icon; verify with a local staged archive that default/custom-prefix installs, reruns, and failed reinstall/update checks preserve existing files and report success/failure correctly.
- [x] 5.4 Verify the repository contains only `.pot`/`.po`/`.desktop.in` text sources and that ignore rules and CI checks reject or ignore compiled `.mo` and generated desktop artifacts.

## 6. Documentation

- [x] 6.1 Update the Cartapacio documentation notebook for internationalization: add a development page describing catalog extraction, `msgfmt --check`, local compilation into ignored output, adding a locale, and the no-binary rule; update `docs/development.md`, `docs/installation.md`, `docs/development/verification.md`/related links, refresh affected `updated` front-matter timestamps, and update `CHANGELOG.md` Unreleased; verify `cargo test --test docs_cartapacio` and `openspec validate --all --strict` pass.

## 7. Refactoring and strict verification

- [x] 7.1 Refactor the changed localization, error-mapping, formatting, tooling, and packaging code to remove duplication and simplify helpers without changing specified behavior; verify `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test`, `cargo build`, `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps --document-private-items`, and `openspec validate --all --strict` all exit 0.
