# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Rust source file line limit`
  TO: `### Requirement: Source file line limit`

## MODIFIED Requirements

### Requirement: Application identity and icons
The application MUST bundle the `io.github.cartapacio.Cartapacio` application icon and required symbolic UI icons as local SVG assets, and MUST display the bundled icon in the About dialog and as the default window icon without depending on a system icon theme.

#### Scenario: About dialog shows application icon
- **WHEN** the user opens the About dialog
- **THEN** the dialog shows the bundled Cartapacio application icon

#### Scenario: Incomplete system icon theme
- **WHEN** the active desktop icon theme is unavailable or lacks icons required by the interface
- **THEN** the application renders its bundled SVG icons instead of missing-icon placeholders

### Requirement: Linking against Ubuntu 26.04 system libraries
The application MUST ship as an Electron application whose runtime dependencies resolve from Ubuntu 26.04 system libraries and bundled Electron resources without requiring a development toolchain at runtime.

#### Scenario: Running without additional dependencies
- **WHEN** the packaged application runs on an Ubuntu 26.04 desktop with GNOME
- **THEN** the application starts using its bundled Electron runtime and declared system runtime packages without installing extra development packages

#### Scenario: Verifiable dynamic linking
- **WHEN** the packaged Electron binary's dynamic dependencies are inspected with `ldd` and Debian dependency tooling
- **THEN** required system libraries resolve from package-managed system paths rather than unmanaged copies outside the declared package dependencies
