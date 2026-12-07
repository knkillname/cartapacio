# keyboard-accessibility Specification

## Purpose

Make core reader and content operations usable from the keyboard and discoverable by assistive technology.

## Requirements

### Requirement: Core accelerators

The application SHALL provide accelerators for new page, child page, rename,
move, add attachment, search, preferences, shortcuts, and sidebar toggling.

#### Scenario: Inspecting actions

- **WHEN** the application action map is inspected
- **THEN** each core action has its documented accelerator

### Requirement: Focusable surfaces

The sidebar, section list, search results, search entry, editor, and preview
SHALL accept keyboard focus.

#### Scenario: Tabbing through the window

- **WHEN** the user moves focus with the keyboard
- **THEN** lists, the entry, editor, and preview are reachable

### Requirement: Accessible names

Icon-only controls and major content surfaces SHALL expose meaningful names.

#### Scenario: Inspecting icon buttons

- **WHEN** an icon-only control is inspected
- **THEN** it has a tooltip and accessible label naming its action

### Requirement: Shortcut discoverability

The Keyboard Shortcuts dialog SHALL list the same accelerators registered on the
window actions.

#### Scenario: Opening shortcuts

- **WHEN** the shortcuts dialog opens
- **THEN** it includes New Page, Rename Page, Move Page, Add Attachment, and Search

### Requirement: Keyboard row activation

Sidebar and section rows SHALL support keyboard context menus and Enter-style
activation.

#### Scenario: Opening a section row

- **WHEN** a focused section row is activated
- **THEN** its page/section content opens
