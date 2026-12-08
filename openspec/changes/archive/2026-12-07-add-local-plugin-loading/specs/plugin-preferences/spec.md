# Spec Delta

## MODIFIED Requirements

### Requirement: Per-vault plugin enablement

The vault settings SHALL accept a `plugins.disabled` list of plugin identifiers
and a `plugins.enabled` list of local plugin identifiers. Every built-in plugin
SHALL be enabled unless its identifier appears in `plugins.disabled`. Every local
plugin SHALL remain disabled unless its identifier appears in `plugins.enabled`
and not in `plugins.disabled`. An absent `plugins` section SHALL mean every
built-in plugin is enabled and every local plugin is disabled.

#### Scenario: Enabling everything by default

- **WHEN** a vault has no `plugins` section
- **THEN** every built-in plugin is active and every local plugin is inactive

#### Scenario: Disabling one plugin

- **WHEN** a vault lists a built-in plugin under `plugins.disabled`
- **THEN** that plugin does not contribute to the preview and the others stay
  active

#### Scenario: Enabling a local plugin

- **WHEN** a vault lists a local plugin under `plugins.enabled`
- **THEN** that local plugin may activate after explicit consent

#### Scenario: Reading both lists

- **WHEN** a local plugin is listed under both `plugins.enabled` and
  `plugins.disabled`
- **THEN** the disabled list wins and the plugin stays inactive
