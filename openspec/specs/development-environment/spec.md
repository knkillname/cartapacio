# development-environment Specification

## Purpose

Defines a reproducible containerized development environment for Cartapacio with GNOME native dependencies, required development tools, and access to the host Wayland graphical session.

## Requirements

### Requirement: Development image based on Ubuntu 26.04
The development container MUST be built from Ubuntu 26.04 and MUST include the Rust toolchain and GTK4, libadwaita, and GLib development dependencies discoverable through `pkg-config`.

#### Scenario: Image built with native dependencies
- **WHEN** the devcontainer is rebuilt
- **THEN** the image builds successfully and `pkg-config --modversion gtk4 libadwaita-1` returns valid versions inside the container

### Requirement: GNOME icon theme and resource tooling
The development container MUST include the Adwaita icon theme and GLib resource compiler so the application can render its icons and bundle its application icon during builds.

#### Scenario: Icon theme and resource compiler are available
- **WHEN** the application builds and runs inside the container
- **THEN** `glib-compile-resources` is on `PATH` and the Adwaita icon theme is available as an icon fallback

### Requirement: Development tools available on PATH
The container MUST install OpenCode and OpenSpec as development tools and MUST expose the `opencode` and `openspec` commands on the container user's `PATH`, including in non-interactive shells.

#### Scenario: Commands available without reloading the shell
- **WHEN** the container user runs `opencode --version` and `openspec --version` in a non-interactive shell
- **THEN** both commands are found on `PATH`, exit with status code 0, and print their versions

### Requirement: Graphical applications on the host desktop
The development container MUST allow a graphical application started inside the container to be displayed on the host's GNOME desktop through the existing Wayland session, without installing an alternative display server.

#### Scenario: Window visible on the host via Wayland
- **WHEN** a GTK4 application runs inside the container from a host Wayland session
- **THEN** the window appears on the host desktop and can be interacted with

#### Scenario: Access to the host user session
- **WHEN** an application in the container needs the user's D-Bus session
- **THEN** the container environment variables point to the mounted user runtime and the application can use the host session bus

### Requirement: Software rendering without a dedicated GPU
The container MUST be able to display GTK4 applications without exposing GPU devices to the container, using software rendering as a fallback.

#### Scenario: Startup without a DRI device
- **WHEN** the GTK4 application runs in the container without `/dev/dri` available
- **THEN** the window is displayed using software rendering or the configured fallback renderer without failing due to the lack of a GPU

### Requirement: Gettext catalog tooling
The development container MUST include GNU gettext command-line tools on `PATH`, including `xgettext`, `msgfmt`, and `msgmerge`, so contributors can extract, validate, compile, and update translation catalogs without installing additional packages.

#### Scenario: Catalog tools are available
- **WHEN** a contributor runs `xgettext --version`, `msgfmt --version`, and `msgmerge --version` inside the container
- **THEN** all commands are found on `PATH`, exit with status code 0, and print their versions

#### Scenario: Catalogs compile locally without repository artifacts
- **WHEN** a contributor compiles the source `.po` catalogs with `msgfmt` into an ignored output directory
- **THEN** the command exits with status code 0 and writes `.mo` files only into that ignored directory
