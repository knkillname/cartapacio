# menus Specification

## Purpose

Provide HIG-compliant primary, page, and context menus for the Cartapacio
window, with accessible icon buttons and grouped actions.

## Requirements

### Requirement: Primary menu above the sidebar

The sidebar header SHALL provide a primary menu button labelled "Main Menu". Its
menu SHALL contain Preferences, Keyboard Shortcuts, Help, and About Cartapacio.
It SHALL NOT contain Close or Quit.

#### Scenario: Showing the primary menu

- **WHEN** the primary menu button is activated
- **THEN** the menu lists Preferences, Keyboard Shortcuts, Help, and About Cartapacio

#### Scenario: Keeping Close and Quit out

- **WHEN** the primary menu is inspected
- **THEN** it contains no Close or Quit item

#### Scenario: Accessible menu button

- **WHEN** the primary menu button is inspected
- **THEN** it has the tooltip and accessible name "Main Menu"

### Requirement: Page menu in the content header

The content header SHALL provide a page menu button labelled "Page menu". Its
menu SHALL contain New Child Page…, Rename…, Move…, Add Attachment…, Copy Link,
and Delete….

#### Scenario: Showing the page menu

- **WHEN** the page menu button is activated
- **THEN** the menu lists the six page actions

#### Scenario: Grouping page actions

- **WHEN** the page menu is built
- **THEN** related actions are grouped and the menu contains no submenus

### Requirement: Section context menu

A section row SHALL open a context menu with New Page…, Rename Section…, Move
Section…, and Delete Section….

#### Scenario: Opening a section context menu

- **WHEN** a section row is right-clicked
- **THEN** the section context menu opens with the four section actions

#### Scenario: Opening a section context menu from the keyboard

- **WHEN** a section row is focused and Menu or Shift+F10 is pressed
- **THEN** the section context menu opens

### Requirement: Page context menu

A page row in the sidebar and a page row in the section overview SHALL open a
context menu with the same page actions as the header menu.

#### Scenario: Opening a sidebar page context menu

- **WHEN** a page row is right-clicked
- **THEN** the page context menu opens with New Child Page…, Rename…, Move…, Add Attachment…, Copy Link, and Delete…

#### Scenario: Opening a section-overview page context menu

- **WHEN** a page row in the section overview is right-clicked
- **THEN** the page context menu opens rather than the section menu

### Requirement: Menu actions resolve

Every menu item SHALL reference a registered window action. Actions that belong
to later changes SHALL exist and safely do nothing.

#### Scenario: Inspecting menu actions

- **WHEN** the primary, page, and section menus are inspected
- **THEN** every action name resolves through the window action map

### Requirement: Menu structure and accessibility

Menus SHALL use header capitalization, 3–12 top-level items, grouped sections,
and no submenus. Icon-only menu buttons SHALL have tooltips and accessible
names.

#### Scenario: Keeping menus compact

- **WHEN** a menu is built
- **THEN** it has at most twelve top-level items and no submenu entries

#### Scenario: Accessible page menu button

- **WHEN** the page menu button is inspected
- **THEN** it has the tooltip and accessible name "Page menu"
