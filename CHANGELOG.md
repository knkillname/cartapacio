# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Added an **Open Resources Directory** action to the Resource Explorer for folder notebooks (disabled with an accessible explanation in `.zip` notebooks) and double-click/keyboard OS-default opening for every resource file without extension/executable blocklists.
- Added explicit development-channel installer options (`--dev` on Linux/macOS, `-Dev` on Windows) that install the latest unstable build from the rolling `dev` GitHub prerelease built from `main`, with the standard checksum/signature verification and a clear user-risk warning.
- Added `cartapacio-mcp --init dsh --notebook <path>` to configure existing native and Flatpak DeepSeek Harness profiles automatically (including the complete MCP bundle module graph and narrow Flatpak notebook access), plus a DeepSeek Harness MCP handbook with one-command setup, a copy-paste setup prompt, catalog-verified examples, and troubleshooting.

### Changed

- Page display titles now come only from the filename stem: hyphen/underscore separators are humanized, the first character is capitalized, legacy YAML `title` metadata is ignored and removed on save, and entering a title renames the page to its escaped lowercase-hyphen slug.

### Fixed

- Fixed page saving in the packaged app when a loaded page's baseline could not cross the Electron IPC bridge (`An object could not be cloned.`), so Ctrl+S, Done, window close, and quit can save edits again; suggested and destructive action buttons now keep their accent/danger hover surfaces instead of turning grey.
- Fixed launching Cartapacio from the application grid on Ubuntu installations that restrict unprivileged user namespaces by having the one-line installer configure a per-user AppArmor sandbox profile.

## [1.0.0] - 2026-12-29

### Added

- Added full support for **folder and single-file `.zip` notebooks**, including live editing, resources, images, search, links, Trash, and recovery.
- Added **notebook-scoped Trash** with restore, undo, permanent deletion, and optional automatic emptying after 1 hour, 1 day, 3 days, 7 days, 14 days, or 30 days from Notebook Settings.
- Added the **Productivity** plugin with inbox capture, tasks, projects, waiting, and someday views, plus the default-enabled **GitHub Markdown** plugin with alerts, footnotes, strikethrough, safe HTML, autolinks, and offline emoji shortcodes.
- Added the optional **Breadcrumbs** navigation bar and optional **Tasks Explorer**, plus default-enabled Read-view **Tables** with accessible, theme-aware layout and raw Markdown preserved in Edit view.
- Added quick page navigation from the header with `Ctrl+L`, case- and accent-tolerant autocomplete, and a clickable page title.
- Added Edit-view undo/redo, crash recovery, external-change conflict protection, and safer saves that preserve file permissions.
- Added recent notebooks with last-page restoration, notebook opening from the command line and file manager, and faster background loading for large notebooks with a loading indicator.
- Added complete translations for Spanish, French, German, Brazilian Portuguese, and Italian, including localized dates, file sizes, desktop entries, and installer messages.
- Added downloadable releases for Ubuntu/Debian (amd64 and arm64), Fedora-compatible RPM distributions (x86_64 and aarch64), macOS (arm64 and x64, ad-hoc signed and not notarized), and Windows (x64, unsigned), with checksums, documented Gatekeeper/SmartScreen approval steps, and one-line installers and updaters.
- Added a local **MCP server** for authorized folder and `.zip` notebooks, with tools, resources, prompts, and OpenMCP compatibility.
- Added Zim Light and Zim Dark themes alongside the existing appearance and reading theme options.

### Changed

- Cartapacio is now presented as a **calm, personal desktop wiki** throughout the app, documentation, package metadata, and screenshots.
- **BREAKING:** the one-line installer commands moved to new `install/` locations (`install/install-linux.sh`, `install/install-macos.sh`, and `install/install-windows.ps1`); update saved installer URLs.
- Tasks Explorer is now optional, while Productivity and GitHub Markdown are enabled by default for new and existing notebooks unless disabled.
- Tab, search, and settings controls now follow the calmer desktop styling, with clearer icons and keyboard-friendly navigation.
- Color Theme options are now listed alphabetically by their displayed localized names.

### Removed

- Removed obsolete GTK4/libadwaita installer requirements, the old `--no-install-deps` installer option, and legacy Rust-era tooling and documentation.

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
