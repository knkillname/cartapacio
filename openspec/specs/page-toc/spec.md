# page-toc Specification

## Purpose

Provides an opt-in, collapsible Read-view table of contents derived from document headings so readers can inspect and navigate long pages.

## Requirements

### Requirement: Toggleable table of contents
The `toc` capability MUST be registered enabled by default, appear in Preferences as `Table of Contents`, and contribute a collapsible Contents side panel on the right side of the Read view only when enabled and the rendered document contains at least one heading with extractable text. The side panel MUST be controlled by a header toggle available only when the panel has entries, and MUST NOT be embedded in the Markdown body or rendered as a page extra above or below it.

#### Scenario: Enabled table of contents appears
- **WHEN** the `toc` capability is enabled and the open page body contains headings
- **THEN** Read view shows a Contents side panel on the right listing those headings and a checked header `Table of Contents` toggle while the Markdown body remains free of TOC widgets

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `toc` capability resolves active and its Preferences switch is on

#### Scenario: Page without headings omits section
- **WHEN** the `toc` capability is enabled and the open page body contains no headings
- **THEN** Read view shows no Contents side panel or empty toggle

#### Scenario: Disabled table of contents is absent
- **WHEN** the `toc` capability is disabled
- **THEN** Read view shows no Contents side panel or header toggle regardless of page headings

#### Scenario: Edit view hides table of contents
- **WHEN** the user enters Edit view
- **THEN** the Contents side panel and header toggle are hidden and raw Markdown source remains editable without extra widgets

#### Scenario: Contents is not rendered outside Markdown
- **WHEN** the `toc` capability is enabled and the rendered document has headings
- **THEN** the Markdown body contains no embedded TOC element and no separate Contents panel appears above or below the Read view outside the right-hand side panel

### Requirement: Table of contents entries
The Contents side panel MUST list document headings in document order, excluding headings with no extractable text, with indentation reflecting heading level and duplicate headings represented as distinct entries.

#### Scenario: Headings preserve order and level
- **WHEN** a page body contains a level-one heading, a level-two heading, and another level-one heading
- **THEN** the Contents side panel lists them in that order with indentation reflecting their levels

#### Scenario: Leading title heading is included
- **WHEN** a page body begins with a level-one title heading followed by a level-two section heading
- **THEN** the Contents side panel lists both headings in document order

#### Scenario: Duplicate headings both appear
- **WHEN** a page body contains two headings with the same text
- **THEN** the Contents side panel shows two entries that navigate to their respective occurrences

#### Scenario: Heading-like lines in code blocks are ignored
- **WHEN** a page body contains `# Not a heading` inside a fenced code block
- **THEN** that line does not appear in the Contents side panel

### Requirement: Table of contents navigation
Activating an entry in the Contents side panel with a pointer click or keyboard activation MUST scroll the Read view to that heading and move the Read view cursor or focus to the heading without changing page selection, navigation history, or editor content.

#### Scenario: Pointer navigates to heading
- **WHEN** the user clicks a Contents entry for a heading far down a long page
- **THEN** the Read view scrolls that heading into view and the heading is focused for keyboard continuation

#### Scenario: Keyboard navigates to heading
- **WHEN** a Contents entry has focus and the user presses Return or Space
- **THEN** the same heading is scrolled into view and focused without using a pointer

#### Scenario: Navigation from the table of contents does not open a new page
- **WHEN** the user activates a Contents entry
- **THEN** the current page remains selected and Back or Forward history is unchanged

### Requirement: Table of contents placement and accessibility
The Contents side panel MUST be shown on the right side of the Read view beside the Markdown content in a native libadwaita split view, be collapsible through the header toggle control exposing its pressed state and accessible name, scroll independently from the Markdown document, keep entries in logical focus order, and distinguish levels with indentation or text rather than color alone. At compact widths the side panel MUST overlay the content instead of squeezing it.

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

### Requirement: Table of contents refreshes with content and settings
The Contents side panel MUST refresh when the capability toggle changes or the open page content is re-rendered after editing, so entries and heading navigation targets match the current rendered body.

#### Scenario: Toggling capability refreshes entries
- **WHEN** the user enables or disables the `toc` capability while a page is open in Read view
- **THEN** the Contents side panel and header toggle appear or disappear without reopening the page

#### Scenario: Edited headings update entries
- **WHEN** the user edits headings in Edit view and returns to Read view
- **THEN** the Contents side panel lists the current headings and entries navigate to the current heading positions
