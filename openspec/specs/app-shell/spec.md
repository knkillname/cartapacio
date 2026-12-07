# app-shell Specification

## Purpose

Define how Cartapacio starts and presents its primary shell so later reader and editor features attach to a stable, launchable Adwaita window.

## Requirements

### Requirement: Application launch

Launching Cartapacio with `python -m cartapacio` SHALL start one application instance with the application ID `io.github.knkillname.Cartapacio` and present a primary window.

#### Scenario: Launch without arguments

- **WHEN** the user runs `python -m cartapacio` with no arguments
- **THEN** one primary Cartapacio window is presented

#### Scenario: No GTK warnings on launch

- **WHEN** the application starts and presents its primary window
- **THEN** no GTK critical or warning messages are emitted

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

### Requirement: Welcome placeholder

The primary window SHALL contain a header bar and a placeholder page whose title is "Cartapacio" and whose guidance text is "Open a Wiki Folder to begin".

#### Scenario: Placeholder content

- **WHEN** the primary window is presented without a vault
- **THEN** the window shows a header bar and the welcome placeholder with the expected title and guidance text

### Requirement: Close and quit actions

The primary window SHALL provide a close action bound to `Ctrl+W`, and the application SHALL provide a quit action bound to `Ctrl+Q`.

#### Scenario: Closing the window from the keyboard

- **WHEN** the user presses `Ctrl+W` while the primary window is focused
- **THEN** the primary window closes

#### Scenario: Quitting the application from the keyboard

- **WHEN** the user presses `Ctrl+Q` while the primary window is focused
- **THEN** the application quits

### Requirement: Version and help options

`--version` SHALL print the application version as `cartapacio <version>` and exit successfully without opening a window. `--help` SHALL print usage that lists the available options and exit successfully.

#### Scenario: Printing the version

- **WHEN** the user runs `python -m cartapacio --version`
- **THEN** the command prints `cartapacio <version>` and exits with status 0

#### Scenario: Printing help

- **WHEN** the user runs `python -m cartapacio --help`
- **THEN** the command prints usage listing `--version`, `--vault`, and `--debug` and exits with status 0

### Requirement: Vault and debug options

The command line SHALL accept `--vault PATH` and `--debug`. Accepting either option SHALL NOT change the welcome placeholder in this capability.

#### Scenario: Passing a vault path

- **WHEN** the user runs the shell with `--vault` and a directory path
- **THEN** the application starts and still shows the welcome placeholder

#### Scenario: Passing the debug flag

- **WHEN** the user runs the shell with `--debug`
- **THEN** the application starts and still shows the welcome placeholder

### Requirement: Last vault persistence

The application SHALL store the directory passed with `--vault` as the last vault path. Storing it SHALL NOT change the welcome placeholder until vault loading is implemented.

#### Scenario: Remembering a vault path

- **WHEN** the user launches the application with `--vault` and a directory
- **THEN** the directory is stored as the last vault path
- **AND** the welcome placeholder still appears

### Requirement: Invalid command-line arguments

The command line SHALL reject unknown options with a non-zero exit status and a usage message.

#### Scenario: Rejecting an unknown option

- **WHEN** the user runs the shell with an unrecognized option
- **THEN** the command prints a usage message and exits with a non-zero status
