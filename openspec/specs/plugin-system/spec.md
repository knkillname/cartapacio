# plugin-system Specification

## Purpose

Define a stable, syntax-neutral extension contract that lets built-in plugins
enrich the preview and the wiki without changing Markdown page files.

## Requirements

### Requirement: Plugin manifest and API compatibility

Every plugin SHALL declare a manifest with a unique identifier, display name,
version, and plugin API version. The host SHALL accept a plugin only when its API
major version matches the version provided by the application.

#### Scenario: Accepting a compatible plugin

- **WHEN** a plugin declares the current plugin API version
- **THEN** the host registers it and exposes its contributions

#### Scenario: Rejecting an incompatible plugin

- **WHEN** a plugin declares a different API major version
- **THEN** the host does not register it and records a readable diagnostic

### Requirement: Deterministic plugin registration

The host SHALL order registered plugins deterministically by plugin identifier
and SHALL reject a second plugin that reuses an existing identifier.

#### Scenario: Rejecting a duplicate identifier

- **WHEN** two plugins declare the same identifier
- **THEN** only the first registration is active and a diagnostic explains the
  rejection

#### Scenario: Stable order

- **WHEN** plugins are registered in different input orders
- **THEN** the host exposes their contributions in the same deterministic order

### Requirement: Syntax-neutral contributions by default

The host SHALL expose hooks that decorate or claim existing CommonMark
constructs: fenced-block renderers, widget-fence renderers, HTML-class
transformers, link decorators, heading decorators, document decorators, metadata
fields, index providers, style contributions, and UI panel providers. These
contributions SHALL NOT change how unclaimed Markdown parses. A plugin MAY add
inline syntax only through an explicit Markdown-extension contribution that the
host installs on the preview parser.

#### Scenario: Registering inline syntax

- **WHEN** a plugin registers an inline-syntax extension
- **THEN** the preview parser uses its delimiter rules while code spans and
  fenced blocks keep their literal text

#### Scenario: Claiming a fenced info string

- **WHEN** a plugin registers a renderer for an info string
- **THEN** fences carrying that info string are rendered by the plugin

#### Scenario: Producing a widget

- **WHEN** a plugin registers a widget-fence renderer for an info string
- **THEN** a fence carrying that info string becomes an app-owned widget with an
  inert inline preview

#### Scenario: Adding page furniture

- **WHEN** a plugin registers a document decorator
- **THEN** it can add generated page furniture without changing the Markdown body

#### Scenario: Leaving unknown fences alone

- **WHEN** a fence carries an info string no plugin claims
- **THEN** the preview renders an ordinary code block with its language class

### Requirement: Preview integration

The preview SHALL apply plugin contributions while rendering a page, SHALL pass
the current page path and appearance to plugin hooks, and SHALL remain
byte-compatible with the existing preview when no plugin contributes.

#### Scenario: Rendering without plugins

- **WHEN** the preview renders with an empty plugin host
- **THEN** it produces the same document as the preview before the kernel existed

#### Scenario: Rendering with a plugin

- **WHEN** a page contains a construct claimed by an active plugin
- **THEN** the preview contains that plugin's rendered output

### Requirement: Plugin failure isolation

A failure in one plugin contribution SHALL NOT prevent the rest of the page from
rendering. The preview SHALL show a visible inline callout that names the plugin
identifier and the error.

#### Scenario: A renderer raises an error

- **WHEN** a plugin fails while rendering a fenced block
- **THEN** the preview shows an inline plugin error callout and the surrounding
  page content still renders

#### Scenario: A decorator raises an error

- **WHEN** a link or heading decorator fails
- **THEN** the host records a diagnostic and leaves that construct unchanged

### Requirement: Plugin diagnostics

The host SHALL expose diagnostics for rejected registrations and runtime
failures without duplicates, so the application can explain plugin state.

#### Scenario: Inspecting diagnostics

- **WHEN** a plugin is rejected or fails
- **THEN** the host reports the plugin identifier, severity, and a readable
  message

### Requirement: GTK-free kernel

The plugin kernel and its built-in registry SHALL import without GTK, Adwaita,
WebKit, Gio, GLib, or GObject.

#### Scenario: Importing the kernel without a graphical environment

- **WHEN** the plugin package is imported in a process without GTK
- **THEN** it imports successfully and does not load `gi`
