# mermaid Specification

## Purpose

Turn a standard `mermaid` fenced block into a local, sandboxed diagram without a
new Markdown delimiter or a remote rendering service.

## Requirements

### Requirement: Mermaid fenced blocks

A fenced code block with the `mermaid` info string SHALL become a diagram in the
app-owned widget pane. Other fences SHALL keep their existing behavior.

#### Scenario: Rendering a flowchart

- **WHEN** a page contains a `mermaid` fence with a flowchart
- **THEN** the preview shows a diagram pane for that fence

#### Scenario: Leaving other fences alone

- **WHEN** a page contains a `python` fence
- **THEN** it still renders as a code block

### Requirement: Bundled offline runtime

The Mermaid engine SHALL ship inside the application package and SHALL run only
inside the app-owned widget host. It SHALL NOT load a remote script, style, font,
or image.

#### Scenario: Rendering without a network

- **WHEN** a diagram renders while the machine is offline
- **THEN** the diagram still appears

#### Scenario: Keeping the page sandbox

- **WHEN** a diagram renders
- **THEN** the page preview remains JavaScript-free and the widget policy blocks
  network access

### Requirement: Strict diagram security

The Mermaid initialization SHALL use its strict security level and SHALL disable
HTML labels. Diagram text SHALL NOT become active page markup.

#### Scenario: Rendering a label with HTML

- **WHEN** a diagram label contains HTML-looking text
- **THEN** the text is shown as text and does not become markup

### Requirement: Diagram themes

The diagram SHALL follow the current light, dark, or high-contrast appearance.

#### Scenario: Switching to dark

- **WHEN** the application uses the dark appearance
- **THEN** the diagram uses the dark Mermaid theme

### Requirement: Diagram errors

An invalid diagram SHALL show its source and a readable error inside the widget
pane instead of a blank frame.

#### Scenario: Invalid diagram syntax

- **WHEN** the Mermaid source cannot be parsed
- **THEN** the pane shows the source and an error message

### Requirement: Fixed diagram pane

The diagram SHALL use a fixed-height pane and the runtime's larger-view action.
The page SHALL not auto-size the diagram.

#### Scenario: Opening a larger diagram

- **WHEN** the user activates the larger-view action
- **THEN** the diagram opens in the larger dialog
