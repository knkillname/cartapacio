# shell-plugins Specification

## Purpose

Defines the compile-time registry of optional shell plugins, their configuration scope, generated Preferences and Notebook Settings controls, persisted enablement state, and activation behavior.

## Requirements

### Requirement: Built-in journal plugin
The compiled shell plugin registry MUST include an available `journal` plugin labeled `Journal`, enabled by default, whose enablement controls the journal menu actions, the `Ctrl+J` shortcut, and the sidebar journal calendar view.

#### Scenario: Journal plugin is registered and enabled by default
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** the `journal` descriptor is available, labeled `Journal`, and the plugin is active by default

#### Scenario: Disabling the journal plugin removes its entry points
- **WHEN** the user disables the Journal plugin in Notebook Settings while a notebook is open
- **THEN** `Today’s Journal`, `Journal for Date…`, `Ctrl+J`, and the sidebar journal view toggle are removed, the sidebar shows the page tree if the calendar was displayed, and journal note files remain unchanged

#### Scenario: Enabling the journal plugin restores its entry points immediately
- **WHEN** the user enables the Journal plugin in Notebook Settings
- **THEN** its menu items, shortcut, and sidebar journal view toggle become available without restarting the application

#### Scenario: Notebook override disables the journal plugin
- **WHEN** the active notebook sets `[plugins] journal = false` while the app-wide preference is enabled
- **THEN** the journal entry points and sidebar calendar view are hidden for that notebook, the sidebar shows the page tree, and note files remain unchanged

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

### Requirement: Global shell plugin preferences
Global shell plugins MUST be configured only through app-wide Preferences and MUST apply to every notebook or none. Preferences MUST show an accessible switch row for each registered global plugin with its label, description, effective app-wide state, and availability reason when unavailable; toggling MUST persist and apply immediately without modifying notebook files.

#### Scenario: Global plugin row appears in Preferences
- **WHEN** the user opens Preferences with global shell plugins registered
- **THEN** the **Plugins** group shows an accessible switch row for each global plugin with its label, description, and effective app-wide state, while Markdown capabilities and notebook-scoped plugins remain absent

#### Scenario: Toggling global plugin applies to every notebook
- **WHEN** the user enables the global Breadcrumbs plugin in Preferences while a notebook is open
- **THEN** the breadcrumb bar appears immediately in the active notebook, appears in any other notebook opened afterward, and disabling it hides the bar in every notebook

#### Scenario: Global plugin ignores notebook overrides
- **WHEN** a notebook sets `[plugins] breadcrumbs = true` while the app-wide Breadcrumbs preference is disabled, or sets it to `false` while enabled
- **THEN** the app-wide preference alone determines activation and Notebook Settings does not show a Breadcrumbs override row

#### Scenario: Unavailable global plugin shows reason
- **WHEN** a registered global shell plugin reports itself unavailable
- **THEN** its Preferences row is insensitive, displays the reason, retains the stored preference, and does not activate the plugin

#### Scenario: Global plugin controls are keyboard accessible
- **WHEN** the user navigates Preferences with Tab, arrow keys, Space, and Esc
- **THEN** every global plugin switch is reachable with a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Generated notebook plugin overrides
The Notebook Settings dialog MUST present an accessible switch row for every registered notebook-scoped shell plugin with its label, description, effective notebook state, and availability reason when unavailable. Toggling MUST write an explicit notebook override and apply immediately; `Use Global Default` removes an override, unavailable rows stay insensitive while retaining state, and Preferences MUST NOT duplicate notebook-scoped plugin controls.

#### Scenario: Override row appears automatically
- **WHEN** a notebook-scoped shell plugin is present in the static registry and a notebook is open
- **THEN** Notebook Settings shows a switch row for it with its label, description, and effective notebook state

#### Scenario: Toggle applies immediately
- **WHEN** the user switches a notebook-scoped shell plugin on or off in Notebook Settings
- **THEN** the running shell mounts or hides its entry points without restarting the application

#### Scenario: Preferences omits plugin controls
- **WHEN** the user opens Preferences
- **THEN** no notebook-scoped shell plugin switch rows appear, while global shell plugins may appear in their own group and the app-wide Color Theme remains available

#### Scenario: Reset removes notebook override
- **WHEN** the active notebook overrides a notebook-scoped shell plugin and the user activates `Use Global Default` in Notebook Settings
- **THEN** the explicit override is removed and the row returns to the inherited global default state

#### Scenario: Unavailable plugin shows reason
- **WHEN** a registered notebook-scoped shell plugin reports itself unavailable
- **THEN** its Notebook Settings row is insensitive, displays the reason, and does not activate the plugin

#### Scenario: Notebook Settings are keyboard accessible
- **WHEN** the user navigates the Notebook Settings dialog with Tab, arrow keys, Space, and Esc
- **THEN** every notebook-scoped plugin switch is reachable with a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Persisted shell plugin preferences
Shell plugin app-wide states MUST persist under the existing Cartapacio preferences file outside notebooks using versioned `key=value` content written atomically. Missing, unreadable, malformed, or unsupported-version files MUST fall back to descriptor defaults. Preferences writes global plugin switches only to app preferences, while Notebook Settings writes per-notebook overrides only for notebook-scoped plugins to root `cartapacio.toml` without modifying app preferences or note files.

#### Scenario: Stored preference survives restart
- **WHEN** an existing preferences file enables or disables a shell plugin and the application starts again
- **THEN** a stored global plugin state applies to every notebook, while a notebook-scoped plugin remains in that stored default state unless overridden by the active notebook

#### Scenario: Malformed preferences fall back safely
- **WHEN** the preferences file is missing, unreadable, malformed, or has an unsupported version
- **THEN** the application uses descriptor defaults and does not fail to start

#### Scenario: Notebook overrides stay inside notebooks
- **WHEN** the user toggles a notebook-scoped shell plugin in Notebook Settings while a notebook is open
- **THEN** the notebook's `cartapacio.toml` override is updated, the app preferences file outside the notebook is unchanged, and no note file is modified

#### Scenario: Preferences global plugin changes stay outside notebooks
- **WHEN** the user toggles a global shell plugin in Preferences
- **THEN** only the app preferences file changes, and notebook configuration files and note files remain unchanged

### Requirement: Static shell plugin activation
The shell MUST query plugin activation through a UI-independent feature set resolved from app-wide requested preferences overlaid with the active notebook's overrides for notebook-scoped plugins only and descriptor availability. Global plugins MUST ignore notebook overrides. Disabling a plugin MUST remove its entry points and active surface without changing note bytes or baseline Markdown rendering.

#### Scenario: Disabled plugin has no entry point
- **WHEN** a shell plugin is disabled
- **THEN** its header controls, shortcuts, and views are not exposed by the shell

#### Scenario: Disabling an active plugin leaves its view
- **WHEN** the user disables a shell plugin while its view is displayed
- **THEN** the shell leaves that view, restores the note or placeholder content, and leaves note files unchanged

#### Scenario: Notebook override disables a plugin
- **WHEN** the active notebook sets a notebook-scoped plugin override to false while the app-wide preference is enabled
- **THEN** the plugin's entry points and views are hidden for that notebook, its active view is left if displayed, and note files remain unchanged

#### Scenario: Global plugin ignores notebook override
- **WHEN** the active notebook sets a global plugin override while the app-wide preference differs
- **THEN** plugin activation follows only the app-wide preference and note files remain unchanged

### Requirement: No third-party plugin runtime
Cartapacio MUST NOT load plugin code from notebooks, user configuration, environment variables, network resources, or worker threads. Shell plugins and Markdown capabilities are first-party modules compiled into the application bundle; workers/utility processes run trusted first-party compute and are not a security boundary for third-party code.

#### Scenario: User-supplied plugin files are ignored
- **WHEN** plugin-like files or unknown identifiers appear in preferences, notebook configuration, or user data directories
- **THEN** the application never imports, evaluates, or executes them and uses only bundled first-party features

#### Scenario: Worker processes are not advertised as plugin sandboxes
- **WHEN** architecture or security documentation describes background workers
- **THEN** it identifies them as trusted compute for indexing/search/scanning and not as a sandbox for untrusted plugins

### Requirement: Built-in productivity plugin
The compiled shell plugin registry MUST include an available notebook-scoped `productivity` plugin enabled by default, whose localized identity and enablement control the productivity entry points, quick-capture action, content view, and settings surface. Disabling it MUST immediately leave active productivity surfaces and MUST NOT modify note files.

#### Scenario: Productivity plugin is registered enabled
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** `productivity` is available, notebook-scoped, and active by default

#### Scenario: Notebook override enables productivity immediately
- **WHEN** the user enables Productivity in Notebook Settings for the active notebook
- **THEN** `cartapacio.toml` writes an explicit `[plugins] productivity = true` override and the productivity entry points become available without restarting or modifying note files

#### Scenario: Notebook override disables productivity immediately
- **WHEN** the active notebook sets `[plugins] productivity = false` while the app-wide preference is enabled
- **THEN** productivity entry points, shortcuts, and active surfaces are hidden for that notebook and note files remain unchanged

#### Scenario: Disabling while a productivity view is open
- **WHEN** the user disables the productivity plugin while its content view is displayed
- **THEN** the shell leaves the view, restores the previous note or placeholder content, and hides the view control

### Requirement: Built-in GitHub Markdown plugin
The compiled shell plugin registry MUST include an available notebook-scoped `github-markdown` plugin labeled `GitHub Markdown`, enabled by default, with localized label and description in every shipped locale. Its enablement MUST control the GitHub-style Markdown profile in Read view; disabling it MUST immediately restore existing Markdown fallback behavior without modifying note bytes.

#### Scenario: GitHub Markdown plugin is registered enabled
- **WHEN** the compiled plugin registry and fresh default preferences are resolved
- **THEN** `github-markdown` is available, notebook-scoped, labeled `GitHub Markdown`, and active by default

#### Scenario: Localized plugin identity
- **WHEN** the interface is shown in English, Spanish, French, German, Brazilian Portuguese, or Italian
- **THEN** the plugin label and description appear translated in that locale without a trailing period

#### Scenario: Notebook override disables GitHub Markdown immediately
- **WHEN** the active notebook sets `[plugins] github-markdown = false` while the app-wide preference is enabled, or the user disables it in Notebook Settings
- **THEN** GitHub-only syntax immediately falls back to existing Markdown behavior for that notebook, the override is persisted only in `cartapacio.toml`, and note files remain unchanged

#### Scenario: Notebook override re-enables GitHub Markdown immediately
- **WHEN** the user enables the GitHub Markdown plugin in Notebook Settings
- **THEN** `cartapacio.toml` or effective notebook state enables the plugin and Read view shows GitHub Markdown elements again without restarting or modifying note files

#### Scenario: Disabling preserves open page content
- **WHEN** the user disables the GitHub Markdown plugin while a page with GitHub syntax is displayed
- **THEN** the page re-renders with existing Markdown fallback behavior, the selection and note bytes stay intact, and no dialog is opened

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
