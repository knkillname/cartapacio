## ADDED Requirements

### Requirement: Built-in trash plugin
The compiled shell plugin registry MUST include an available notebook-scoped `trash` plugin, enabled by default, with localized label and description, whose enablement controls the Trash menu item, Trash dialog, persistent `.cartapacio/trash/` storage, and automatic retention settings; its static Notebook Settings row MUST always exist independently of activation.

#### Scenario: Trash plugin is registered enabled
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `trash` descriptor is available, notebook-scoped, active by default, and has localized label and description

#### Scenario: Localized identity
- **WHEN** the interface is shown in English, Spanish, French, German, Brazilian Portuguese, or Italian
- **THEN** the plugin label and description appear translated in that locale without a trailing period

#### Scenario: Static row remains visible when disabled
- **WHEN** a notebook is open and the `trash` plugin is disabled
- **THEN** its switch row remains present in Notebook Settings with its inactive state so the user can re-enable it, and plugin rows never appear or disappear without recompiling the application

#### Scenario: Disabling hides Trash surfaces and stops persistence
- **WHEN** the user disables the `trash` plugin while a notebook is open
- **THEN** the Trash menu item, Trash dialog, and related entry points disappear immediately, new deletions do not create persistent `.cartapacio/trash/` entries, retention stops, and existing hidden Trash entries remain untouched

#### Scenario: Enabling restores Trash surfaces and existing entries
- **WHEN** the user re-enables the `trash` plugin for the active notebook
- **THEN** the Trash menu item and dialog become available without restarting, existing hidden Trash entries reappear, and configured retention resumes at the next scheduled check

#### Scenario: Notebook override and global default follow notebook scope
- **WHEN** the active notebook sets `[plugins] trash = false` while the app-wide default is enabled, or sets it to `true` after disabling it globally
- **THEN** the notebook override alone determines whether the Trash surfaces, persistence, and retention run for that notebook

#### Scenario: No Trash entry points without an active notebook or plugin
- **WHEN** no notebook is open or the active notebook has the `trash` plugin inactive
- **THEN** no Trash menu item, dialog opener, or transient Trash surface is exposed outside Notebook Settings
