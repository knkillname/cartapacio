# Spec Delta

## MODIFIED Requirements

### Requirement: Notebook settings dialog
A `Notebook Settings` Vue dialog MUST open from the primary menu while a notebook is active and MUST be keyboard accessible and dismissible with Esc. It MUST present journal folder, page template, ignored folders, and generated capability and notebook-scoped plugin controls. Capability and plugin rows MUST show effective state, write an explicit override on change, and offer `Use Global Default` to remove the override.

#### Scenario: Dialog opens from the primary menu
- **WHEN** a notebook is open and the user activates `Notebook Settings`
- **THEN** an accessible modal dialog opens with notebook settings and capability/plugin groups and can be dismissed with Esc

#### Scenario: Global plugins are absent from notebook settings
- **WHEN** the Notebook Settings dialog opens while global shell plugins are registered
- **THEN** no switch row for a global shell plugin appears in its generated plugin group

#### Scenario: Action-row buttons keep compact geometry
- **WHEN** the dialog shows rows with chooser, Add, Clear, Remove, or reset buttons
- **THEN** those suffix buttons stay vertically centered within their rows instead of stretching to the full row height

#### Scenario: Inherited setting can become an override
- **WHEN** the notebook has no Mermaid override, app-wide Mermaid is enabled, and the user switches Mermaid off in the dialog
- **THEN** the switch shows off immediately, an explicit `mermaid = false` override is written, and `Use Global Default` becomes available for that row

#### Scenario: Reset returns to global default
- **WHEN** the user activates `Use Global Default` on an overridden capability or notebook-scoped plugin row
- **THEN** that override is removed from `cartapacio.toml`, the row shows the global default state, and global default changes apply again

#### Scenario: Options are chosen inside the notebook
- **WHEN** the user edits the journal folder, page template, or ignored folders
- **THEN** the dialog offers existing notebook folders or readable pages appropriate to that setting and does not accept escaping or conflicting selections

#### Scenario: First change creates configuration for an existing notebook
- **WHEN** an existing notebook has no `cartapacio.toml` and the user changes a setting in the dialog
- **THEN** the configuration file is created and the change is saved without creating it merely from opening the notebook

#### Scenario: Save failure keeps previous state
- **WHEN** writing `cartapacio.toml` from the dialog fails
- **THEN** a brief toast is shown, the file remains unchanged, and the previous effective settings stay active

### Requirement: Format-preserving configuration updates
Changes made through the `Notebook Settings` dialog MUST update `cartapacio.toml` through the host storage adapter without losing comments, formatting, unknown keys, or unrelated settings. Updates MUST be written atomically so a failed write leaves the existing file unchanged.

#### Scenario: Manual comments and unknown keys are preserved
- **WHEN** `cartapacio.toml` contains comments, custom formatting, and an unknown key and the user changes a capability override in the dialog
- **THEN** the comments, formatting, unknown key, and unrelated settings remain present and only the targeted setting changes

#### Scenario: Existing configuration is never silently replaced
- **WHEN** the dialog updates a notebook whose configuration already contains manual edits
- **THEN** those manual edits remain in the file apart from the specific setting changed in the dialog
