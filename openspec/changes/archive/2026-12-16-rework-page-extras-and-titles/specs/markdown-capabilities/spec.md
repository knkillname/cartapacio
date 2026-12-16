# Spec Delta

## MODIFIED Requirements

### Requirement: Compile-time capability registry
The core library MUST provide a static compile-time capability registry whose entries expose a stable kebab-case identifier, display label, description, default enabled state, availability, and optional declarative contributions for parsing, embedded preview elements, structured side-panel content, or structured page-detail sections rendered in the Properties dialog. Contributors MUST add capabilities by adding a module and one registry entry without runtime loading.

#### Scenario: Capability is registered
- **WHEN** a capability module is added to the static registry
- **THEN** its descriptor is available to preference generation, feature resolution, Read-view rendering, side-panel rendering, and Properties dialog detail rendering without additional boilerplate

#### Scenario: Duplicate or invalid identifiers are rejected
- **WHEN** the registry contains duplicate identifiers or identifiers that are not stable kebab-case slugs
- **THEN** registry validation tests fail

#### Scenario: Runtime lookups cannot load external code
- **WHEN** files in the user configuration directory name unknown capability identifiers
- **THEN** the application ignores those identifiers and only enables capabilities compiled into the registry

### Requirement: Generated capability preferences
The Preferences dialog MUST be generated from the capability registry, present an accessible switch row with the capability label and description for every registered capability, reflect the current enabled state, and apply changes immediately to the open Read view, its capability-provided side panel, and the next opened Properties dialog without restarting or modifying note files.

#### Scenario: Toggle appears automatically
- **WHEN** a capability is present in the registry
- **THEN** the Preferences dialog shows a switch row for it labeled with the descriptor label and description

#### Scenario: Toggle updates Read view immediately
- **WHEN** the user switches a capability on or off while a page is open in Read view
- **THEN** the Read view re-renders with the new capability state and its side panel appears, disappears, or updates without restarting the application or changing the note file, and Properties reflects the new state

#### Scenario: Toggle is keyboard accessible
- **WHEN** the user navigates the Preferences dialog with Tab, arrow keys, Space, and Esc
- **THEN** every capability switch is reachable, has a visible focus indicator and accessible label, and the dialog can be dismissed with Esc

### Requirement: Disabled capability fallback preserves sources
When a capability is disabled, its syntax MUST remain ordinary Markdown or literal text in Read view, its embedded elements, side-panel content, and Properties dialog page-detail sections MUST not appear, and toggling the capability MUST NOT alter note bytes or front matter.

#### Scenario: Disabled syntax stays visible as Markdown
- **WHEN** a note contains syntax associated with a disabled capability
- **THEN** Read view displays that syntax as ordinary text or a code block according to the strict Markdown baseline

#### Scenario: Toggling does not modify notes
- **WHEN** the user enables or disables capabilities for an open notebook
- **THEN** every note file remains byte-for-byte unchanged apart from any unrelated user edits saved through the normal editor flow

## REMOVED Requirements

### Requirement: Declarative Read-view capability contributions
**Reason**: Read-view page-extra panels are removed; capabilities now contribute embedded Markdown elements, side-panel content, or Properties dialog page-detail sections.
**Migration**: Implement `side_panel` for side-panel content or `page_details` for structured sections in the Properties dialog.

## ADDED Requirements

### Requirement: Declarative capability contributions
Capabilities MUST contribute only through UI-independent declarations—parser or model additions, embedded preview elements, structured side-panel content, or structured page-detail sections for the Properties dialog—rendered by generic front-end widgets. Core capability modules MUST NOT depend on GTK widgets.

#### Scenario: Page details render generically in Properties
- **WHEN** an enabled capability contributes structured page-detail sections
- **THEN** the Properties dialog renders those sections with generic front-end widgets without capability-specific widgets in the core library

#### Scenario: Preview element renders with fallback
- **WHEN** an enabled capability contributes an embedded preview element with fallback content
- **THEN** the Read view renders the element inside the Markdown flow when supported or shows the fallback content when rendering fails

#### Scenario: Side-panel content renders generically
- **WHEN** an enabled capability contributes structured side-panel content
- **THEN** the Read view renders it in the right-hand side panel with generic front-end widgets without capability-specific widgets in the core library

#### Scenario: Disabled capability is inert
- **WHEN** a capability is disabled
- **THEN** its declared parser extensions, embedded elements, side-panel content, and Properties dialog page-detail sections are not applied
