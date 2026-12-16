# Spec Delta

## MODIFIED Requirements

### Requirement: Toggleable Mermaid capability
The `mermaid` capability MUST be registered enabled by default, appear in Preferences as `Mermaid Diagrams` with a description of fenced diagram rendering, and render fenced Mermaid blocks as diagrams in Read view only while enabled.

#### Scenario: Enabled Mermaid block renders
- **WHEN** the `mermaid` capability is enabled and the open page contains a fenced `mermaid` code block
- **THEN** Read view displays a rendered diagram instead of the code block source

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `mermaid` capability resolves active and its Preferences switch is on

#### Scenario: Disabled Mermaid block remains code
- **WHEN** the `mermaid` capability is disabled and the open page contains a fenced `mermaid` code block
- **THEN** Read view displays the original fenced source as an ordinary code block

#### Scenario: Edit view always shows source
- **WHEN** the user enters Edit view while the `mermaid` capability is enabled
- **THEN** the editor shows the original fenced Mermaid Markdown source without diagram widgets

#### Scenario: Toggling Mermaid updates the open page
- **WHEN** the user enables or disables the `mermaid` capability while a page with Mermaid blocks is open in Read view
- **THEN** Read view re-renders those blocks between code blocks and diagrams without restarting or modifying the note
