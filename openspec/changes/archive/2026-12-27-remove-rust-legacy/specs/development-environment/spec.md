# Spec Delta

## MODIFIED Requirements

### Requirement: GNOME icon theme and resource tooling
The development environment MUST provide the local icon and illustration assets plus Electron packaging tooling so the application does not depend on a system icon theme at runtime.

#### Scenario: Icon theme and resource compiler are available
- **WHEN** the application builds inside the container
- **THEN** bundled SVG assets are present and Electron packaging tools are available from the project dependencies
