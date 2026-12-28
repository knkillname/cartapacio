# Spec Delta

## MODIFIED Requirements

### Requirement: Productivity plugin identity and activation
The compiled first-party shell plugin registry MUST include an available, notebook-scoped `productivity` plugin enabled by default, with localized label and description in every shipped locale. While active it MUST expose its entry points and views; disabling it MUST remove them immediately, leave any active view, and preserve all note bytes.

#### Scenario: Registered and enabled by default
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `productivity` plugin descriptor is available, notebook-scoped, and active by default

#### Scenario: Localized plugin identity
- **WHEN** the interface is shown in English, Spanish, French, German, Brazilian Portuguese, or Italian
- **THEN** the plugin label and description appear translated in that locale without using a trademarked methodology name

#### Scenario: Disabling removes productivity surfaces
- **WHEN** the user disables the productivity plugin while one of its views or capture surfaces is open
- **THEN** the shell leaves that view, hides entry points and shortcuts immediately, and leaves every note file unchanged

#### Scenario: Re-enabling restores productivity surfaces
- **WHEN** the user re-enables the productivity plugin in Notebook Settings
- **THEN** its entry points and views become available again without restarting or rewriting notes
