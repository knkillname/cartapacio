# markdown-capabilities Specification

## Purpose

Defines Cartapacio's compile-time capability registry, generated Notebook Settings override controls, persisted enablement state, and declarative Read-view extension contract for opt-in Markdown features.

## Requirements

### Requirement: Compile-time capability registry
The isomorphic TypeScript core MUST provide a static compile-time capability registry bundled into the application. Each entry exposes a stable kebab-case identifier, label, description, default state, availability, and optional declarative parser, preview, side-panel, or Properties contributions. Contributors add capabilities by adding one core module and one registry entry; runtime loading from user files is forbidden.

#### Scenario: Capability is registered
- **WHEN** a capability module is added to the static TypeScript registry
- **THEN** its descriptor is available to Notebook Settings row generation, feature resolution, Read-view rendering, side-panel rendering, and Properties dialog detail rendering without additional boilerplate

#### Scenario: Duplicate or invalid identifiers are rejected
- **WHEN** the registry contains duplicate identifiers or identifiers that are not stable kebab-case slugs
- **THEN** registry validation tests fail

#### Scenario: Runtime lookups cannot load external code
- **WHEN** files in the user configuration directory name unknown capability identifiers
- **THEN** the application ignores those identifiers and only enables capabilities compiled into the bundle

### Requirement: Generated notebook capability overrides
The Notebook Settings dialog MUST be generated from the capability registry with an accessible switch row for every registered capability showing its label, description, effective notebook state, and availability reason when unavailable. Toggling MUST write an explicit notebook override and apply immediately without restarting or modifying note files; `Use Global Default` removes an override. Preferences MUST NOT duplicate capability controls.

#### Scenario: Override row appears automatically
- **WHEN** a capability is present in the registry and a notebook is open
- **THEN** Notebook Settings shows a switch row for it labeled with the descriptor label and description and showing its effective notebook state

#### Scenario: Toggle updates Read view immediately
- **WHEN** the user switches a notebook capability on or off while a page is open in Read view
- **THEN** the Read view re-renders with the new capability state and its side panel appears, disappears, or updates without restarting the application or changing the note file, and Properties reflects the new state

#### Scenario: Preferences omits capability controls
- **WHEN** the user opens Preferences
- **THEN** no Markdown capability switch rows appear and the app-wide Color Theme remains available

#### Scenario: Reset removes notebook override
- **WHEN** the active notebook overrides a capability and the user activates `Use Global Default` in Notebook Settings
- **THEN** the explicit override is removed and the row returns to the inherited global default state

#### Scenario: Toggle is keyboard accessible
- **WHEN** the user navigates the Notebook Settings dialog with Tab, arrow keys, Space, and Esc
- **THEN** every capability switch is reachable, has a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Persisted capability preferences
App-wide capability defaults MUST persist under `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to `$HOME/.config/cartapacio/preferences.conf`, using atomic versioned `key=value` content. Missing or invalid files MUST fall back to descriptor defaults and unknown identifiers MUST be ignored. Notebook capability controls write only root `cartapacio.toml` overrides and MUST NOT modify app preferences or note files.

#### Scenario: Stored preference changes survive restart
- **WHEN** an existing preferences file enables or disables a capability and the application starts again
- **THEN** the capability remains in that stored global default state unless overridden by the active notebook

#### Scenario: Unknown or removed capability is ignored
- **WHEN** the preferences file contains an identifier not present in the registry
- **THEN** the application ignores that entry and keeps defaults for known capabilities

#### Scenario: Malformed preferences fall back safely
- **WHEN** the preferences file is missing, unreadable, has an unsupported version, or contains malformed values
- **THEN** the application uses descriptor defaults and does not fail to start

#### Scenario: Notebook overrides stay inside notebooks
- **WHEN** the user toggles a capability in Notebook Settings while a notebook is open
- **THEN** the notebook's `cartapacio.toml` override is updated, the app preferences file outside the notebook is unchanged, and no note file is modified

### Requirement: Declarative capability contributions
Capabilities MUST contribute only through UI-independent declarations—parser or model additions, embedded preview elements, structured side-panel content, or structured page-detail sections for the Properties dialog—rendered by generic front-end components. Core capability modules MUST NOT depend on Electron, Vue, DOM, or other UI frameworks.

#### Scenario: Page details render generically in Properties
- **WHEN** an enabled capability contributes structured page-detail sections
- **THEN** the Properties dialog renders those sections with generic front-end components without capability-specific core UI dependencies

#### Scenario: Preview element renders with fallback
- **WHEN** an enabled capability contributes an embedded preview element with fallback content
- **THEN** the Read view renders the element inside the Markdown flow when supported or shows the fallback content when rendering fails

#### Scenario: Side-panel content renders generically
- **WHEN** an enabled capability contributes structured side-panel content
- **THEN** the Read view renders it in the right-hand side panel with generic front-end components without capability-specific core widgets

#### Scenario: Disabled capability is inert
- **WHEN** a capability is disabled
- **THEN** its declared parser extensions, embedded elements, side-panel content, and Properties dialog page-detail sections are not applied

### Requirement: Disabled capability fallback preserves sources
When a capability is disabled, its syntax MUST remain ordinary Markdown or literal text in Read view, its embedded elements, side-panel content, and Properties dialog page-detail sections MUST not appear, and toggling the capability MUST NOT alter note bytes or front matter.

#### Scenario: Disabled syntax stays visible as Markdown
- **WHEN** a note contains syntax associated with a disabled capability
- **THEN** Read view displays that syntax as ordinary text or a code block according to the strict Markdown baseline

#### Scenario: Toggling does not modify notes
- **WHEN** the user enables or disables capabilities for an open notebook
- **THEN** every note file remains byte-for-byte unchanged apart from any unrelated user edits saved through the normal editor flow

### Requirement: Capability availability is visible
Each capability descriptor MUST report whether the capability is available in the running build. An unavailable capability MUST appear insensitive in Notebook Settings with a short accessible reason while retaining its persisted state.

#### Scenario: Unavailable capability shows reason
- **WHEN** a registered capability reports itself unavailable
- **THEN** its Notebook Settings row is insensitive, displays the reason, and does not affect Read view rendering

#### Scenario: Availability recovers without losing preference
- **WHEN** a capability becomes available after being unavailable and restarting
- **THEN** its persisted enabled state takes effect while the capability is available

### Requirement: Capability authoring workflow is documented
Project documentation MUST explain how to add a capability by creating a UI-independent module, exposing its descriptor, registering it in the static list, declaring contributions, and adding unit tests for its core behavior without depending on Electron, Vue, or DOM APIs.

#### Scenario: Contributor finds the extension workflow
- **WHEN** a contributor reads the project documentation for adding Markdown capabilities
- **THEN** they find the registry location, descriptor and contribution contract, Notebook Settings row generation behavior, testing expectations, and the rule against Electron, Vue, or DOM dependencies in core capability modules

### Requirement: Tables Markdown capability
The compiled capability registry MUST include an available `tables` capability labeled `Tables`, enabled by default, whose parser option enables GitHub-style pipe tables only while active and available. When disabled or unavailable, pipe-table syntax MUST remain ordinary strict Markdown text and note bytes MUST remain unchanged.

#### Scenario: Tables capability is registered
- **WHEN** the compiled capability registry and default preferences are resolved
- **THEN** the `tables` descriptor is available, labeled `Tables`, enabled by default, and active

#### Scenario: Tables parser option is gated
- **WHEN** the Tables capability is active and available
- **THEN** the resolved feature set contributes the table parser option; disabling it or marking it unavailable removes the option without affecting other capabilities

#### Scenario: Disabled Tables keeps fallback text
- **WHEN** the Tables capability is disabled for a notebook containing pipe-table Markdown
- **THEN** Read view preserves the pipe syntax as ordinary paragraph text without a table grid and no note file is modified
