# Spec Delta

## MODIFIED Requirements

### Requirement: Native GNOME main window
The application MUST start as a GTK4 application with libadwaita and MUST show a main window with a header bar hosting the notebook interface, exiting cleanly when the window is closed.

#### Scenario: Main window startup
- **WHEN** the application binary runs in a compatible graphical session
- **THEN** a window with libadwaita styling appears containing a header bar and the notebook interface

#### Scenario: Clean shutdown
- **WHEN** the user closes the main window
- **THEN** the application process exits with status code 0
