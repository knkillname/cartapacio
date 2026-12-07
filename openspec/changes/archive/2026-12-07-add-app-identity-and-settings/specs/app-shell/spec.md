# Spec Delta

## MODIFIED Requirements

### Requirement: Primary window

The primary window SHALL be titled "Cartapacio" and be resizable. On first launch it SHALL open at 1100 by 720 pixels; on later launches it SHALL use the stored size and maximized state.

#### Scenario: Window properties

- **WHEN** the primary window is presented
- **THEN** its title is "Cartapacio" and it is resizable

#### Scenario: First launch

- **WHEN** no stored window state exists
- **THEN** the window opens at 1100 by 720 pixels and is not maximized

#### Scenario: Restored window state

- **WHEN** a stored size and maximized state exist
- **THEN** the window opens with that size and maximized state

## ADDED Requirements

### Requirement: Window state persistence

The application SHALL store the primary window's width, height, and maximized state when the window closes, and SHALL NOT overwrite the stored size while the window is maximized.

#### Scenario: Saving size on close

- **WHEN** the user resizes the window and closes it
- **THEN** the new width and height are stored

#### Scenario: Saving while maximized

- **WHEN** the user closes a maximized window
- **THEN** the maximized state is stored and the previous unmaximized size is retained

### Requirement: Appearance preference

The application SHALL persist an appearance preference with the values `follow-system`, `light`, and `dark`, defaulting to `follow-system`, and SHALL apply it at startup.

#### Scenario: Following the system

- **WHEN** the appearance preference is `follow-system`
- **THEN** the application follows the system colour scheme

#### Scenario: Forcing dark

- **WHEN** the appearance preference is `dark`
- **THEN** the application uses the dark colour scheme even if the system prefers light

#### Scenario: Forcing light

- **WHEN** the appearance preference is `light`
- **THEN** the application uses the light colour scheme even if the system prefers dark

### Requirement: Last vault persistence

The application SHALL store the directory passed with `--vault` as the last vault path. Storing it SHALL NOT change the welcome placeholder until vault loading is implemented.

#### Scenario: Remembering a vault path

- **WHEN** the user launches the application with `--vault` and a directory
- **THEN** the directory is stored as the last vault path
- **AND** the welcome placeholder still appears
