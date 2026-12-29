# development-environment Specification

## Purpose

Defines a reproducible containerized development environment for Cartapacio with GNOME desktop runtime dependencies, required development tools, and access to the host Wayland graphical session.

## Requirements

### Requirement: Development image based on Ubuntu 26.04
The development container MUST be built from Ubuntu 26.04 and MUST include a supported Node.js LTS toolchain, npm, Electron runtime libraries, and Playwright dependencies required to build and test the TypeScript Electron and Vue application.

#### Scenario: Image built with native dependencies
- **WHEN** the devcontainer is rebuilt
- **THEN** the image builds successfully and `node --version`, `npm --version`, and the installed Playwright/Electron test dependencies are available inside the container

### Requirement: GNOME icon theme and resource tooling
The development environment MUST provide the local icon and illustration assets plus Electron packaging tooling so the application does not depend on a system icon theme at runtime.

#### Scenario: Icon theme and resource compiler are available
- **WHEN** the application builds inside the container
- **THEN** bundled SVG assets are present and Electron packaging tools are available from the project dependencies

### Requirement: Development tools available on PATH
The container MUST install OpenCode and OpenSpec as development tools and MUST expose `opencode` and `openspec` on the container user's `PATH`, including in non-interactive shells.

#### Scenario: Commands available without reloading the shell
- **WHEN** the container user runs `opencode --version` and `openspec --version` in a non-interactive shell
- **THEN** both commands are found on `PATH`, exit with status code 0, and print their versions

### Requirement: Graphical applications on the host desktop
The development container MUST allow the Electron application started inside the container to be displayed on the host's GNOME desktop through the existing Wayland/X11 session without installing an alternative display server, and tests MUST support a headless display fallback such as Xvfb.

#### Scenario: Window visible on the host via Wayland
- **WHEN** an Electron application runs inside the container from a host Wayland session
- **THEN** the window appears on the host desktop and can be interacted with

#### Scenario: Access to the host user session
- **WHEN** an application in the container needs the user's D-Bus session and a test session is headless
- **THEN** the container environment points to the mounted user runtime, tests can use Xvfb, and the host session remains accessible

### Requirement: Software rendering without a dedicated GPU
The development container and E2E configuration MUST be able to run the application without GPU devices exposed, using software rendering when needed.

#### Scenario: Startup without a DRI device
- **WHEN** the application runs in the container without `/dev/dri` available
- **THEN** the window or test harness can start using software rendering or the configured fallback flags without failing due to lack of GPU

### Requirement: Gettext catalog tooling
The development container MUST include GNU gettext command-line tools on `PATH`, including `xgettext`, `msgfmt`, and `msgmerge`, so contributors can extract, validate, compile, and update translation catalogs for the TypeScript/Vue sources and shell installer.

#### Scenario: Catalog tools are available
- **WHEN** a contributor runs `xgettext --version`, `msgfmt --version`, and `msgmerge --version` inside the container
- **THEN** all commands are found on `PATH`, exit with status code 0, and print their versions

#### Scenario: Catalogs compile locally without repository artifacts
- **WHEN** a contributor compiles the source `.po` catalogs with the project i18n tooling into an ignored output directory
- **THEN** the command exits with status code 0 and writes compiled catalogs only into that directory

### Requirement: Debian packaging tooling
The development container and the verification/release jobs MUST provide standard Debian packaging tools `dpkg-deb` and `dpkg-shlibdeps` on `PATH` so the Electron packaging scripts and tests run without installing extra tools during verification.

#### Scenario: Container can build and test a package
- **WHEN** a contributor runs the packaging script or its integration test inside the development container
- **THEN** `dpkg-deb` and `dpkg-shlibdeps` are available and the package is created and inspected without additional package installation

#### Scenario: CI and release environments install packaging tools
- **WHEN** the verification or release workflow runs on Ubuntu 26.04
- **THEN** its dependency installation step provides the Debian packaging tools before invoking the packaging script or its tests

### Requirement: RPM packaging tooling and Fedora validation environment
The Ubuntu development and verification environments MUST provide the RPM packaging tools needed for fixture-based RPM structural tests, and CI MUST provide a Fedora environment capable of installing, launching, upgrading, and removing the built RPM without requiring contributors to run Fedora locally.

#### Scenario: Ubuntu can run structural RPM tests
- **WHEN** the Ubuntu verification environment runs RPM packaging tests
- **THEN** `rpmbuild`, `rpm`, and RPM payload extraction tools are available and the fixture-based package checks pass

#### Scenario: CI provides Fedora runtime validation
- **WHEN** the verification or release workflow runs the RPM validation job
- **THEN** a Fedora container environment installs the built RPM with its native package manager and runs the headless application smoke and lifecycle checks without relying on Ubuntu-only package tools
