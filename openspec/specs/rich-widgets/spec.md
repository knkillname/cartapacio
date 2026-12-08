# rich-widgets Specification

## Purpose

Let trusted built-in plugins render script-backed widgets in an isolated
app-owned surface without enabling scripts in the page preview.

## Requirements

### Requirement: App-owned widget host

The application SHALL render rich widgets in a separate app-owned WebKit view,
not inside the page preview document. The page preview SHALL keep JavaScript
disabled.

#### Scenario: Previewing a page

- **WHEN** a page contains no widget
- **THEN** the page preview keeps JavaScript disabled

#### Scenario: Rendering a widget

- **WHEN** a trusted plugin supplies a widget document
- **THEN** the widget runs in the app-owned host and the page preview stays
  script-free

### Requirement: Widget sandbox policy

The widget document SHALL use its own content security policy that allows only
inline app scripts and styles plus data images. It SHALL block remote scripts,
styles, fonts, images, frames, objects, forms, and connections. The host SHALL
block link navigation, form submission, and new windows.

#### Scenario: Blocking a remote resource

- **WHEN** a widget references an HTTP URL
- **THEN** the widget policy blocks it

#### Scenario: Blocking navigation

- **WHEN** a widget contains a link or form
- **THEN** the host does not navigate away from the widget

### Requirement: Fixed pane and larger view

The widget SHALL appear in a pane with a fixed height chosen by the plugin. The
pane SHALL offer an app-owned action that opens the same widget in a larger
dialog. The page SHALL not auto-size the widget.

#### Scenario: Opening the larger view

- **WHEN** the user activates the larger-view action
- **THEN** the widget opens in a larger dialog

#### Scenario: Keeping the pane fixed

- **WHEN** the widget content changes size
- **THEN** the inline pane keeps its configured height

### Requirement: Widget themes

The widget document SHALL expose light, dark, and high-contrast theme classes
and styles that follow the current application appearance.

#### Scenario: Following dark mode

- **WHEN** the application uses the dark appearance
- **THEN** the widget document carries the dark theme class

### Requirement: Widget failure fallback

A widget that fails to load or has no usable content SHALL show a readable
fallback in the pane instead of a blank frame.

#### Scenario: A failed widget

- **WHEN** the widget view reports a load failure
- **THEN** the pane shows a readable fallback message

### Requirement: Widget accessibility

Every widget pane SHALL have an accessible name from its title and an accessible
larger-view action. The widget SHALL remain keyboard reachable.

#### Scenario: Inspecting the pane

- **WHEN** a widget pane is created
- **THEN** its view and larger-view action have accessible labels
