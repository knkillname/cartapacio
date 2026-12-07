# Spec Delta

## MODIFIED Requirements

### Requirement: Application launch

Launching Cartapacio with `python -m cartapacio`, the installed `cartapacio`
console script, or `hatch run cartapacio` SHALL start one application instance
with the application ID `io.github.knkillname.Cartapacio` and present a primary
window.

#### Scenario: Launch without arguments

- **WHEN** the user runs `python -m cartapacio` with no arguments
- **THEN** one primary Cartapacio window is presented

#### Scenario: Installed command

- **WHEN** the package is installed and the user runs `cartapacio --version`
- **THEN** the command prints the application version and exits successfully

#### Scenario: Hatch task

- **WHEN** the user runs `hatch run cartapacio --version`
- **THEN** the task forwards the argument and prints the application version

#### Scenario: No GTK warnings on launch

- **WHEN** the application starts and presents its primary window
- **THEN** no GTK critical or warning messages are emitted
