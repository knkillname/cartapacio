# app-shell Specification

## Purpose

Provides the minimal executable shell of Cartapacio as a GTK4 desktop application with libadwaita, dynamically linked against the Ubuntu 26.04 system libraries.

## Requirements

### Requirement: Native GNOME main window
The application MUST start as a GTK4 application with libadwaita and MUST show a main window with a header bar hosting the notebook interface, exiting cleanly when the window is closed.

#### Scenario: Main window startup
- **WHEN** the application binary runs in a compatible graphical session
- **THEN** a window with libadwaita styling appears containing a header bar and the notebook interface

#### Scenario: Clean shutdown
- **WHEN** the user closes the main window
- **THEN** the application process exits with status code 0

### Requirement: Linking against Ubuntu 26.04 system libraries
The binary MUST be built against the GTK4 and libadwaita libraries from Ubuntu 26.04 and MUST link them dynamically without requiring additional library packages on an Ubuntu 26.04 desktop with GNOME.

#### Scenario: Running without additional dependencies
- **WHEN** the compiled binary runs on an Ubuntu 26.04 desktop with GNOME
- **THEN** the application starts using the system GTK4 and libadwaita libraries without installing extra packages

#### Scenario: Verifiable dynamic linking
- **WHEN** the binary's dynamic dependencies are inspected with `ldd`
- **THEN** the GTK4 and libadwaita libraries resolve from system paths rather than copies bundled with the application

### Requirement: Strict static analysis and formatting
The Cargo project MUST include versioned strict lint configuration so that formatting, strict Clippy analysis across all targets and features, and compilation complete without errors or warnings in the development environment.

#### Scenario: Strict quality checks pass
- **WHEN** `cargo fmt --check`, `cargo clippy --all-targets --all-features -- -D warnings`, and `cargo build` run inside the container
- **THEN** all three commands exit with status code 0

#### Scenario: Strict lint settings are part of the repository
- **WHEN** the repository is inspected
- **THEN** the rustfmt configuration and strict Clippy lint settings are versioned alongside the Cargo project
