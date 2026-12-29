## MODIFIED Requirements

### Requirement: Trash and configuration tools
The server MUST expose Trash listing/restoration and format-preserving notebook configuration read/update tools only when the authorized workspace's `trash` plugin is active, scoped to that workspace's internal Trash; inactive plugins MUST return a structured plugin-inactive error. Permanent deletion and emptying MUST require explicit confirmation; restoration MUST reject path collisions; configuration updates MUST preserve formatting; app-wide visual preferences MUST NOT be exposed.

#### Scenario: Restore and collision rejection
- **WHEN** a client restores a free Trash entry of an authorized workspace with the `trash` plugin active or attempts to restore onto an occupied path
- **THEN** free targets restore exact bytes and remove the entry from that workspace's internal Trash, while collisions keep the entry and occupying files unchanged

#### Scenario: Permanent deletion requires confirmation
- **WHEN** a client deletes a Trash entry permanently or empties Trash without `confirm: true`
- **THEN** the operation is rejected without changing Trash and succeeds only with explicit confirmation against the authorized workspace's Trash

#### Scenario: Trash operations stay inside the authorized workspace
- **WHEN** a client lists, restores, deletes, or empties Trash through two different authorized notebook workspaces with active `trash` plugins
- **THEN** each workspace exposes only its own internal Trash entries, operations affect only that workspace's hidden `.cartapacio/trash` subtree, and app-wide user-data Trash is neither read nor written

#### Scenario: Inactive Trash plugin returns structured error
- **WHEN** a client calls any Trash list, restore, permanent-delete, or empty tool for an authorized workspace whose `trash` plugin is disabled
- **THEN** the server returns a structured plugin-inactive error without reading or modifying any file or Trash entry

#### Scenario: Cross-workspace Trash entry is rejected
- **WHEN** a client attempts to restore or delete a Trash entry that belongs to a different authorized workspace
- **THEN** the server returns a structured not-found/authorization error and leaves both workspaces' Trash unchanged

#### Scenario: Notebook configuration updates preserve formatting
- **WHEN** a client reads or updates notebook settings such as initial page, ignored folders, journal folder, template, overrides, or `[trash] retention`
- **THEN** `cartapacio.toml` preserves comments, unrelated settings, and unknown keys while invalid edits leave the previous file active

#### Scenario: Global visual preferences stay outside MCP
- **WHEN** a client inspects or calls the tool catalog
- **THEN** no tool modifies app-wide color themes or global plugin preferences
