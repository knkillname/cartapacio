# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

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

[Unreleased]: https://github.com/knkillname/cartapacio/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/knkillname/cartapacio/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/knkillname/cartapacio/releases/tag/v0.1.0
