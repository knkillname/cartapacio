# Spec Delta

## MODIFIED Requirements

### Requirement: Table of contents placement and accessibility
The Contents side panel MUST be shown on the right side of the Read view beside the Markdown content in a CSS layout matching the native split-view behavior, be collapsible through the header toggle control exposing its pressed state and accessible name, scroll independently from the Markdown document, keep entries in logical focus order, and distinguish levels with indentation or text rather than color alone. At compact widths the side panel MUST overlay the content instead of squeezing it.

#### Scenario: Section collapses and expands
- **WHEN** the user activates the header `Table of Contents` toggle
- **THEN** the side panel hides or shows and the toggle announces its current pressed state

#### Scenario: Entries are accessible controls
- **WHEN** the Contents side panel is inspected with accessibility tools
- **THEN** each entry exposes an accessible name with its heading text and heading level, and the header toggle exposes an accessible name and its shown/hidden state

#### Scenario: High contrast and large text remain readable
- **WHEN** high-contrast mode or large text is enabled
- **THEN** the header toggle, side panel entries, indentation, wrapping, and focus indicators remain readable and distinguishable

#### Scenario: Side panel scrolls independently
- **WHEN** a page has more headings than fit vertically in the side panel
- **THEN** the Contents side panel scrolls within its own right-hand region while the Markdown Read view remains independently scrollable
