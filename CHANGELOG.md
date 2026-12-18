# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Added gettext-based internationalization with source-only `.pot`/`.po`
  catalogs, runtime locale helpers, locale-aware date and file-size formatting,
  Unicode mnemonic allocation, and localized desktop metadata. Compiled `.mo`
  catalogs are generated only during development or release packaging and
  installed with releases; no compiled binaries are stored in the repository.
- Added a complete Spanish (`es`) translation catalog for interface text,
  diagnostics, accessibility labels, and desktop metadata.
- Added Zim Light and Zim Dark color themes inspired by Zim Desktop Wiki's
  Tango-based palette, with green headings, blue links, and contrast-checked
  code and task colors.

### Changed

- Converted UI strings, accessible names, tooltips, toasts, capability/plugin
  descriptors, configuration diagnostics, and domain error presentation to
  complete translatable messages, and replaced notebook `InvalidPath` reason
  strings with typed path problems and typed configuration problems.
- Added automated integration tests for catalog tooling, localized desktop
  generation, and release installer install/update/reinstall flows, and made
  Properties and Page Information timestamps locale-aware.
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

[Unreleased]: https://github.com/knkillname/cartapacio/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/knkillname/cartapacio/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/knkillname/cartapacio/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/knkillname/cartapacio/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/knkillname/cartapacio/releases/tag/v0.1.0
