# theme Specification

## Purpose

Keep the application chrome, preview, and accessibility styling coherent across system, light, dark, and high-contrast modes.

## Requirements

### Requirement: Follow system by default

The application SHALL use the system colour scheme by default and SHALL offer
Follow System, Light, and Dark in Preferences.

#### Scenario: Default appearance

- **WHEN** no preference is stored
- **THEN** the Adwaita colour scheme follows the system

### Requirement: Preview follows chrome

The preview SHALL receive the current dark and high-contrast state when the
chrome or preference changes.

#### Scenario: Switching to dark

- **WHEN** the colour scheme becomes dark
- **THEN** the preview document includes the dark class

#### Scenario: High contrast

- **WHEN** high contrast is active or requested
- **THEN** the preview includes the high-contrast class

### Requirement: Semantic colours

Preview styling SHALL use semantic CSS variables for foreground, background,
muted text, borders, accent, code, and quotes.

#### Scenario: Inspecting the stylesheet

- **WHEN** the preview HTML is rendered
- **THEN** rules reference `var(--bg)` and `var(--fg)` rather than raw colours

### Requirement: Accessible links

Links SHALL be distinguishable without colour alone and SHALL have a visible
focus outline.

#### Scenario: Inspecting links

- **WHEN** a link is rendered
- **THEN** it is underlined and has a focus outline

### Requirement: Inline content styling

Images, tables, and code SHALL remain readable and SHALL not overflow.

#### Scenario: Rendering mixed content

- **WHEN** a page contains an image, table, and fenced code
- **THEN** the preview includes responsive image, bordered table, and scrollable code styles
