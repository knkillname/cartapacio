# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Consolidated push/pull-request verification into four named jobs (`Verify`, `Linux`, `Windows`, and `MacOS`) while keeping all tests and platform builds enabled; `Verify` runs the strict suite, unconditional Playwright E2E, and coverage, while the `Linux` matrix builds/validates tarball, `.deb`, and `.rpm` artifacts on Ubuntu 26.04 and ARM, runs Fedora 43 RPM validation, and uploads `deb-dry-run-<arch>`/`rpm-dry-run-<arch>` artifacts.
- Reorganized repository automation scripts into domain directories under `scripts/verify/`, `scripts/coverage/`, `scripts/i18n/`, `scripts/release/` (`linux/`, `macos/`, `windows/`, `smoke/`), and `scripts/lib/` while keeping existing npm script names and behavior unchanged.
- **BREAKING**: moved the user-facing release installers from repository-root `install.sh`, `install-macos.sh`, and `install-windows.ps1` to `install/install-linux.sh`, `install/install-macos.sh`, and `install/install-windows.ps1`; update one-line raw GitHub installer URLs to the new `install/` paths.
- Positioned Cartapacio as a calm, personal desktop wiki across README, documentation, package metadata, desktop launcher, and Debian description, with complete localized desktop metadata and a refreshed screenshot.

### Removed

- Removed legacy Rust/GTK4-era specification wording, installer GTK4/libadwaita runtime dependency handling and `--no-install-deps`, unused CI/devcontainer GTK4/libadwaita packages, the Rust test-inventory fixture, and the Rust reference capture script.

### Fixed

- Fixed Windows verification failures by opening temporary files with `r+` before `fsyncSync` in `ZipStorageAdapter` and `FolderTrashArea`, and by guarding POSIX-only test assumptions in archive and MCP suites.
- Fixed pipefail failures in Linux/release artifact validation by avoiding early-closing `grep -q` pipelines against `tar`/`rpm`/`unzip`/`dpkg-deb` output.

### Added

- Added the default-enabled **Tables** Markdown capability and Read-view table rendering for GitHub-style pipe tables as accessible, theme-aware grid widgets with column alignment, word-wrapped naturally sized cells, adaptive page width that expands for wide tables up to the available window width with horizontal scrolling only when still needed, inline formatting, disabled fallback to strict Markdown text, and raw source preserved in Edit view.
- Added global-ready shell plugin scope metadata and the optional default-disabled global **Breadcrumbs** shell plugin, configured app-wide in Preferences for every notebook or none, showing a slim dedicated clickable ancestor-to-current page hierarchy bar directly beneath the content header on Read and Resources surfaces with cached page titles, normal navigation and pending-draft behavior, an uncluttered title bar, independent location entry, and no bar or extra vertical space when disabled.

## [1.0.0] - 2026-12-19

### Added

- Added an on-demand header location/address entry activated by clicking the page title or pressing `Ctrl+L`, with case- and accent-tolerant page autocomplete that navigates existing and pending pages while keeping the default header free of persistent breadcrumb chrome.
- Added Edit-view text undo/redo with the GNOME standard `Ctrl+Z` and
  `Ctrl+Shift+Z` shortcuts, isolated crash-recovery snapshots under the XDG
  state directory with a persistent startup recovery banner and deliberate
  recovery list, external-change save conflict detection with HIG alert
  dialogs and a persistent conflict banner, and durable
  permission-preserving atomic note replacement.
- Added live notebook search with a HIG `GtkSearchBar` beneath the content
  header, a `Search Pages` header toggle, `Ctrl+F` and `Esc`/toggle
  restoration, incremental content-view results with symbolic placeholders,
  tolerant accent/typo multi-token matching, relevance ordering, snippets,
  accessible result activation, cancellable coalesced queries, and complete
  active-notebook scope exclusions.
- Added persistent app-wide Trash for deleted pages, pending directories, and
  resources with exact-byte restore, toast Undo sharing the same entry,
  collision protection, HIG permanent-deletion confirmations, and an
  accessible Trash dialog from the main menu.
- Added bounded recent notebooks with a HIG boxed-list `Recent Notebooks…`
  picker, per-notebook last-page restoration with initial-page fallback,
  version-2 state migration, command-line folder launch, desktop `%f` folder
  association, and single-instance folder forwarding.
- Added cancellable off-main-loop notebook opening, refresh scanning, task
  collection, and search coordination with stale-generation rejection, a
  bounded process-local page metadata cache, a grace-delayed accessible
  loading spinner, preserved previous snapshots on failure, and a
  deterministic 1,000+ page stress test with timing output.
- Added native Ubuntu 26.04 Debian packaging for `amd64` and `arm64` via
  `scripts/build-deb.sh` and `packaging/debian/control.in`, with resolved
  runtime dependencies, localized system assets, checksummed release
  publication, packaging tests, and `apt` installation documentation.
- Added a strict continuous-integration verification workflow, reusable
  Ubuntu 26.04 verification gate, release metadata validator, release-readiness
  checklist, and `scripts/verify.sh`; tag release builds and publication are
  gated on the same checks.
- Added gettext-based internationalization with source-only `.pot`/`.po`
  catalogs, runtime locale helpers, locale-aware date and file-size formatting,
  Unicode mnemonic allocation, and localized desktop metadata. Compiled `.mo`
  catalogs are generated only during development or release packaging and
  installed with releases; no compiled binaries are stored in the repository.
- Added complete gettext translation catalogs for Spanish (`es`), French
  (`fr`), German (`de`), Brazilian Portuguese (`pt_BR`), and Italian (`it`),
  covering interface text, diagnostics, accessibility labels, installer
  messages, and desktop metadata; English remains the source language and
  fallback.
- Added a multilingual translation glossary and a per-locale verification
  checklist, including string-freeze, `msgmerge`, and Weblate-ready source-only
  workflows.
- Added optional localized output for `install.sh` using release
  `cartapacio-locale-<locale>.mo` assets for every shipped locale, with silent
  English fallback when `gettext`, a matching catalog, or a valid asset is
  unavailable.
- Added Zim Light and Zim Dark color themes inspired by Zim Desktop Wiki's
  Tango-based palette, with green headings, blue links, and contrast-checked
  code and task colors.

### Changed

- Converted UI strings, accessible names, tooltips, toasts, capability/plugin
  descriptors, configuration diagnostics, and domain error presentation to
  complete translatable messages, and replaced notebook `InvalidPath` reason
  strings with typed path problems and typed configuration problems.
- Added automated integration tests for catalog validation, template
  freshness, catalog headers, shipped-locale completeness, localized desktop
  generation, plural rules and fallbacks, localized installer output, and
  release installer install/update/reinstall flows, and made Properties and
  Page Information timestamps locale-aware.
- Strengthened `scripts/i18n.sh` to enforce template freshness, matching
  locale headers, UTF-8 `Content-Type`, valid `Plural-Forms`, complete shipped
  catalogs, source-only rules, and shipped-locale-only compilation while
  allowing unlisted work-in-progress catalogs.
- Updated release packaging to publish one `cartapacio-locale-<locale>.mo`
  asset per shipped locale alongside archives, Debian packages, and checksums,
  and fail before publishing when the quality gate, release metadata, shipped
  catalog, package, or expected asset is missing or invalid.
- Ordered the Color Theme preferences list alphabetically by displayed
  localized label.

## [0.3.0] - 2026-12-17

### Added

- Added read-view syntax highlighting for fenced code blocks in common
  languages, with plain monospace fallback for untagged or unsupported blocks.
- Added app-wide Appearance preferences (Follow System, Light, Dark) and
  Markdown reading color themes (Colorblind-safe, Monokai, Dracula, GitHub
  Light, GitHub Dark, IDLE Classic) in Preferences, persisted outside notebooks.
- Added page resource bundles with marker-valid note headers, pending pages,
  in-memory drafts for pending and missing-link pages, and complete bundle
  handling for rename, move, delete, undo, and link rewriting.
- Added the temporary **Resources** mode with grid and list views, image
  thumbnails, **Add…**, **Rename…**, **Delete** with **Undo**, and operating
  system default-handler activation.
- Added inline Read-view rendering for relative PNG, JPEG, GIF, SVG, and WebP
  image assets with accessible alt text, bounded asynchronous loading, caching,
  content-width fitting, and safe fallbacks.
- Added contrast-checked broken-link colors and non-color wavy underlines for
  missing, pending, ignored, escaping, and unsafe links.

### Changed

- Read view now uses a colorblind-safe semantic palette with blue-tinted
  headings, colored syntax tokens, red cross and green check task markers, and
  contrast-checked light/dark roles that flatten in high-contrast mode.
- Read-view emphasis now avoids italic and oblique faces in line with GNOME
  HIG guidance, using medium weight and secondary ink instead.
- Replaced debounced autosave with explicit saving on **Done**, `Ctrl+S`,
  navigation, window close, and quit, while unmodified pages and drafts remain
  untouched.
- Plain and malformed Markdown files without the Cartapacio marker are no
  longer pages; inside page bundles they are assets, and outside bundles they
  are ignored untouched. Documentation pages now carry the marker and the
  Resources guide includes a live inline image example.
- Page Information, Properties, the sidebar, notebook scanning, templates,
  initial-page resolution, and ignored-folder handling now understand pending
  pages and managed bundle assets.

### Removed

- Removed debounced autosave and the plain Markdown page format.

## [0.2.0] - 2026-12-16

### Added

- Added optional per-notebook configuration through `cartapacio.toml` for the
  initial page, ignored folders, journal folder, page template, and per-notebook
  capability and plugin overrides.
- Added the **Notebook Settings…** dialog with immediate, format-preserving
  updates that apply live to the open notebook and leave files untouched when
  writes fail.
- New notebooks now receive a default `cartapacio.toml` with commented optional
  settings, while existing notebooks stay unchanged until a setting is edited.
- Notebooks now open their configured or namesake initial page, creating the
  initial page when it is missing.
- Added the project documentation notebook under `docs/`.

### Changed

- Moved **Page Information** sections into the **Properties** dialog and
  removed the Read-view page information panel.
- The **Table of Contents** is now a collapsible right-hand side panel
  controlled from the header instead of a page extra inside the Read view.
- Removed the static title heading above the Markdown body in Read view; the
  page title now comes from the rendered document while the sidebar and window
  title keep using the display title.
- Newly created pages and journal entries now start with a leading Markdown H1
  matching their visible title or identifier; renaming a page does not rewrite
  its body heading.
- Rerunning the installer replaces the installed files even when the requested
  version is already installed, repairing damaged or incomplete installations.
- Documented in-place installation updates and added a link to this changelog
  in `README.md`.

## [0.1.1] - 2026-12-16

### Added

- Added a compile-time shell plugin registry and the **Tasks Explorer** plugin,
  with its own switch in the **Plugins** group of **Preferences**.
- Added generated accessibility labels and focus handling for preference rows.

### Changed

- Enabled all optional Markdown capabilities and the **Tasks Explorer** plugin
  by default while keeping each toggleable from **Preferences**.
- Updated the installer to detect existing installations and update them in
  place while preserving notebooks, preferences, state, and shell configuration.
- Updated the installer to install missing `libgtk-4-1` and `libadwaita-1-0`
  runtime packages automatically, with `--no-install-deps` to opt out.

### Fixed

- Fixed the installer's runtime library detection so large `ldconfig` output no
  longer causes false missing-library errors.

## [0.1.0] - 2026-12-16

### Added

- Added the GTK4 and libadwaita desktop application with plain-folder Markdown
  notebooks, remembered window state, and a nested page sidebar.
- Added Read and Edit views with strict CommonMark rendering, YAML front matter,
  inline title editing, autosave, atomic saves, and unsaved-change safeguards.
- Added page creation, renaming, moving, deletion with undo, tag properties, and
  internal relative links with navigation history and link rewriting.
- Added journal dates, pending task overviews and checkboxes, sidebar context
  menus, and accessible keyboard shortcuts.
- Added the optional **Table of Contents**, **LaTeX Math**, **Mermaid Diagrams**,
  and **Page Information** Read-view capabilities with generated preferences.
- Added the one-line release installer, desktop entry and icon packaging,
  `x86_64` and `aarch64` release archives, and the tag-triggered release
  workflow.

[Unreleased]: https://github.com/knkillname/cartapacio/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/knkillname/cartapacio/compare/v0.3.0...v1.0.0
[0.3.0]: https://github.com/knkillname/cartapacio/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/knkillname/cartapacio/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/knkillname/cartapacio/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/knkillname/cartapacio/releases/tag/v0.1.0
