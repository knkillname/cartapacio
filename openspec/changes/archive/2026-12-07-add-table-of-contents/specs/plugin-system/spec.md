# Spec Delta

## MODIFIED Requirements

### Requirement: Syntax-neutral contributions

The host SHALL expose only hooks that decorate or claim existing CommonMark
constructs: fenced-block renderers, widget-fence renderers, HTML-class
transformers, link decorators, heading decorators, document decorators, metadata
fields, index providers, style contributions, and UI panel providers. It SHALL
NOT add or alter Markdown syntax.

#### Scenario: Claiming a fenced info string

- **WHEN** a plugin registers a renderer for an info string
- **THEN** fences carrying that info string are rendered by the plugin

#### Scenario: Producing a widget

- **WHEN** a plugin registers a widget-fence renderer for an info string
- **THEN** a fence carrying that info string becomes an app-owned widget pane

#### Scenario: Adding page furniture

- **WHEN** a plugin registers a document decorator
- **THEN** it can add generated page furniture without changing the Markdown body

#### Scenario: Leaving unknown fences alone

- **WHEN** a fence carries an info string no plugin claims
- **THEN** the preview renders an ordinary code block with its language class
