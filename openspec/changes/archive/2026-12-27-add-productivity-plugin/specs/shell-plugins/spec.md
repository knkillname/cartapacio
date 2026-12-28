# Spec Delta

## ADDED Requirements

### Requirement: Built-in productivity plugin
The compiled shell plugin registry MUST include an available notebook-scoped `productivity` plugin disabled by default, whose localized identity and enablement control the productivity entry points, quick-capture action, content view, and settings surface. Disabling it MUST immediately leave active productivity surfaces and MUST NOT modify note files.

#### Scenario: Productivity plugin is registered disabled
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** `productivity` is available, notebook-scoped, and inactive by default

#### Scenario: Notebook override enables productivity immediately
- **WHEN** the user enables Productivity in Notebook Settings for the active notebook
- **THEN** `cartapacio.toml` writes an explicit `[plugins] productivity = true` override and the productivity entry points become available without restarting or modifying note files

#### Scenario: Notebook override disables productivity immediately
- **WHEN** the active notebook sets `[plugins] productivity = false` while the app-wide preference is enabled
- **THEN** productivity entry points, shortcuts, and active surfaces are hidden for that notebook and note files remain unchanged

#### Scenario: Disabling while a productivity view is open
- **WHEN** the user disables the productivity plugin while its content view is displayed
- **THEN** the shell leaves the view, restores the previous note or placeholder content, and hides the view control
