# Spec Delta

## MODIFIED Requirements

### Requirement: Compile-time shell plugin registry
The isomorphic TypeScript core MUST provide a static compile-time registry of optional first-party shell plugins whose descriptors expose a stable kebab-case identifier, label, description, default enabled state, configuration scope, and availability. Core plugin modules MUST NOT depend on Electron, Vue, or DOM APIs, and contributors MUST register plugins by adding a module and one static entry without runtime loading.

#### Scenario: Plugin is registered
- **WHEN** a plugin module is added to the static shell plugin registry
- **THEN** its descriptor is available to Preferences or Notebook Settings row generation according to its scope, validation, and shell activation queries

#### Scenario: Plugin scope is exposed
- **WHEN** compiled shell plugin descriptors are inspected
- **THEN** Tasks Explorer and Journal report notebook scope while Breadcrumbs reports global scope

#### Scenario: Invalid descriptors are rejected
- **WHEN** the registry contains duplicate identifiers, non-kebab-case identifiers, empty metadata, or an unavailable plugin without a reason
- **THEN** registry validation tests fail

#### Scenario: Unknown identifiers are ignored
- **WHEN** the preferences file names a plugin identifier not compiled into the registry
- **THEN** the application ignores that entry and applies defaults for known plugins

## ADDED Requirements

### Requirement: No third-party plugin runtime
Cartapacio MUST NOT load plugin code from notebooks, user configuration, environment variables, network resources, or worker threads. Shell plugins and Markdown capabilities are first-party modules compiled into the application bundle; workers/utility processes run trusted first-party compute and are not a security boundary for third-party code.

#### Scenario: User-supplied plugin files are ignored
- **WHEN** plugin-like files or unknown identifiers appear in preferences, notebook configuration, or user data directories
- **THEN** the application never imports, evaluates, or executes them and uses only bundled first-party features

#### Scenario: Worker processes are not advertised as plugin sandboxes
- **WHEN** architecture or security documentation describes background workers
- **THEN** it identifies them as trusted compute for indexing/search/scanning and not as a sandbox for untrusted plugins
