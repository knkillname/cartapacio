# writing-conventions Specification

## Purpose

Keep user-facing language and visuals consistent with the GNOME HIG and Adwaita.

## Requirements

### Requirement: Familiar user language

User-facing strings SHALL use familiar terms and SHALL NOT expose internal terms
such as "vault" or "slug".

#### Scenario: Inspecting a dialog

- **WHEN** the user reads a menu, banner, or dialog
- **THEN** it refers to pages, sections, and Wiki Folders rather than internal concepts

### Requirement: Action ellipses

Menu items and buttons that require further input before acting SHALL end with an
ellipsis.

#### Scenario: Opening a dialog from a menu

- **WHEN** a menu item opens the New Page, Rename, Move, Delete, attachment, or
  section dialog
- **THEN** its label ends with "…"

### Requirement: Symbolic icons

GTK icon names SHALL use symbolic icons.

#### Scenario: Inspecting icon buttons

- **WHEN** an icon is set on a GTK widget
- **THEN** the icon name ends with `-symbolic`

### Requirement: Adwaita typography

GTK widgets SHALL inherit Adwaita typography and SHALL NOT set font families or
sizes directly.

#### Scenario: Inspecting widget styling

- **WHEN** GTK source is audited
- **THEN** it contains no `font-family` or `font-size` declarations

### Requirement: Standard style classes

GTK widgets SHALL use standard Adwaita CSS classes.

#### Scenario: Inspecting CSS classes

- **WHEN** a widget adds a CSS class
- **THEN** the class is one of the standard navigation, list, caption, error, or action classes
