# Spec Delta

## MODIFIED Requirements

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
