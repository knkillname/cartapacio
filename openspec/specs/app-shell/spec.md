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

### Requirement: Application identity and icons
The application MUST bundle the `io.github.cartapacio.Cartapacio` application icon and display it in the About dialog and as the default window icon. If the active system icon theme lacks any required icon, the application MUST fall back to the Adwaita icon theme.

#### Scenario: About dialog shows application icon
- **WHEN** the user opens the About dialog
- **THEN** the dialog shows the bundled Cartapacio application icon

#### Scenario: Incomplete system icon theme
- **WHEN** the active desktop icon theme is unavailable or lacks icons required by the interface
- **THEN** the application falls back to the Adwaita icon theme so icons render instead of missing-icon placeholders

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

### Requirement: Rust source file line limit
Every Rust source file in the repository MUST contain no more than 1000 lines, and the test suite MUST fail with a report naming each offending file and its line count when the limit is exceeded.

#### Scenario: Source files stay within the line limit
- **WHEN** `cargo test` runs
- **THEN** it checks every repository `.rs` file outside `.git/`, `target/`, and local `tmp/` scratch directories and exits with status code 0 when every file has at most 1000 lines

#### Scenario: Oversized source file is rejected
- **WHEN** a Rust source file contains more than 1000 lines
- **THEN** `cargo test` exits with a non-zero status and reports the offending file path and line count

### Requirement: Desktop folder-path launch
The desktop entry template MUST accept a folder path argument and declare folder MIME association for explicit "Open With" launches, and the installer MUST preserve that argument placeholder when rewriting the installed executable path.

#### Scenario: Desktop entry carries a folder placeholder
- **WHEN** the desktop template is generated for packaging or installation
- **THEN** its `Exec` uses the executable followed by `%f` and its `MimeType` includes `inode/directory`

#### Scenario: Installed desktop entry keeps the placeholder
- **WHEN** `install.sh` rewrites `Exec` to the installed binary's absolute path
- **THEN** the resulting `Exec` line ends with `%f` and passes the selected folder path to Cartapacio

#### Scenario: Desktop launch opens the selected folder
- **WHEN** a launcher passes an existing notebook folder path through the desktop file
- **THEN** Cartapacio opens that folder as the active notebook using the same path-handling flow as the command line
