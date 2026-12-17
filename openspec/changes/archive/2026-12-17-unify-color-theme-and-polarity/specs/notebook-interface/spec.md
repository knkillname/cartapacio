# Spec Delta

## MODIFIED Requirements

### Requirement: GNOME HIG main window
The application MUST present the notebook workspace in a resizable libadwaita main window with a header bar, a sidebar navigation area, and a content area that follow GNOME Human Interface Guidelines, use the active Adwaita light or dark style determined by Automatic or the selected color theme, default to a size suited to editing, and remain usable at 1024×600.

#### Scenario: Standard window layout
- **WHEN** the application starts in a graphical GNOME session
- **THEN** a resizable window shows a header bar, a sidebar navigation area, and a content area styled for the active Adwaita color scheme at a default size suited to editing

#### Scenario: Selected color theme determines window style
- **WHEN** the user selects a light or dark named color theme
- **THEN** the main window and its chrome use the corresponding light or dark Adwaita style while Automatic follows the system style

#### Scenario: Minimum desktop size
- **WHEN** the window is resized to 1024×600
- **THEN** all controls remain reachable and the content area remains usable

#### Scenario: Narrow window layout
- **WHEN** the window is narrowed to a compact width
- **THEN** the sidebar collapses while remaining reachable from a header bar control and the content area stays usable
