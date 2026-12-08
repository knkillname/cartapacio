# rich-widgets Specification

## Purpose

Let trusted built-in plugins render script-backed widgets in an isolated
app-owned surface without enabling scripts in the page preview.

## Requirements

### Requirement: App-owned widget host

The application SHALL render rich widgets in a separate app-owned WebKit view,
not inside the page preview document. It SHALL embed an inert inline preview in
the page when one can be produced, and the page preview SHALL keep JavaScript
disabled.

#### Scenario: Previewing a page

- **WHEN** a page contains no widget
- **THEN** the page preview keeps JavaScript disabled

#### Scenario: Rendering a widget

- **WHEN** a trusted plugin supplies a widget document
- **THEN** the page shows an inert inline preview and the live widget runs in the
  app-owned view only when expanded, while the page preview stays script-free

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

### Requirement: Inline preview and larger view

The page SHALL show the widget inline as an inert preview with an Expand action
in its top-right corner. Activating the action SHALL open the live widget in a
resizable app-owned window. If no inline preview can be produced, a compact
fallback card SHALL offer the same action. The page SHALL not auto-size the
widget or reserve a fixed pane in the page flow.

#### Scenario: Opening the larger view

- **WHEN** the user activates the Expand action
- **THEN** the live widget opens in a resizable window

#### Scenario: Keeping the viewer usable

- **WHEN** the widget content changes size
- **THEN** the window keeps a usable minimum size and can be resized

#### Scenario: Falling back to a card

- **WHEN** no inline preview can be produced
- **THEN** a compact card offers the action that opens the live widget

### Requirement: Widget viewer navigation

The expanded widget window SHALL support zooming, panning, and fitting the
content, and SHALL expose accessible zoom and fit actions.

#### Scenario: Zooming and panning

- **WHEN** the user zooms or drags the widget
- **THEN** the view changes without changing the widget document

#### Scenario: Fitting the content

- **WHEN** the user activates Fit to window
- **THEN** the content returns to a centred, fully visible view

### Requirement: Widget themes

The widget document SHALL expose light, dark, and high-contrast theme classes
and styles that follow the current application appearance.

#### Scenario: Following dark mode

- **WHEN** the application uses the dark appearance
- **THEN** the widget document carries the dark theme class

### Requirement: Widget failure fallback

A widget that fails to load or has no usable content SHALL show a readable
fallback card in the page and a readable message in the opened view instead of a
blank frame.

#### Scenario: A failed widget

- **WHEN** the widget view reports a load failure
- **THEN** the fallback card and the opened view show a readable message

### Requirement: Widget accessibility

Every inline widget preview SHALL expose an accessible Expand action, and every
opened widget view SHALL have an accessible name from its title. The preview and
the view SHALL remain keyboard reachable.

#### Scenario: Inspecting the preview

- **WHEN** a widget preview is created
- **THEN** its action and the opened widget view have accessible labels
