# Spec Delta

## MODIFIED Requirements

### Requirement: Application identity and icons
The application MUST bundle the `io.github.cartapacio.Cartapacio` application icon and required symbolic UI icons as local SVG assets, and MUST display the bundled application name, version, and icon in the About dialog and use the bundled icon as the default window icon without depending on a system icon theme.

#### Scenario: About dialog shows application icon
- **WHEN** the user opens the About dialog
- **THEN** the dialog shows the Cartapacio application name, version, and bundled application icon

#### Scenario: Incomplete system icon theme
- **WHEN** the active desktop icon theme is unavailable or lacks icons required by the interface
- **THEN** the application renders its bundled SVG icons instead of missing-icon placeholders
