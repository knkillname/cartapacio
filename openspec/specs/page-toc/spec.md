# page-toc Specification

## Purpose

Provides an opt-in, collapsible Read-view table of contents derived from document headings so readers can inspect and navigate long pages.

## Requirements

### Requirement: Toggleable table of contents
The `toc` capability MUST be registered enabled by default, appear in Preferences as `Table of Contents`, and add a Contents section to Read view only when enabled and the rendered document contains at least one heading with extractable text.

#### Scenario: Enabled table of contents appears
- **WHEN** the `toc` capability is enabled and the open page body contains headings
- **THEN** Read view shows a Contents section listing those headings

#### Scenario: Capability is enabled by default
- **WHEN** no preferences file exists or preferences fall back to defaults
- **THEN** the `toc` capability resolves active and its Preferences switch is on

#### Scenario: Page without headings omits section
- **WHEN** the `toc` capability is enabled and the open page body contains no headings
- **THEN** Read view shows no Contents section or empty toggle

#### Scenario: Disabled table of contents is absent
- **WHEN** the `toc` capability is disabled
- **THEN** Read view shows no Contents section regardless of page headings

#### Scenario: Edit view hides table of contents
- **WHEN** the user enters Edit view
- **THEN** the Contents section is hidden and raw Markdown source remains editable without extra page-extra widgets

### Requirement: Table of contents entries
The Contents section MUST list document headings in document order, excluding the static page title heading and headings with no extractable text, with indentation reflecting heading level and duplicate headings represented as distinct entries.

#### Scenario: Headings preserve order and level
- **WHEN** a page body contains a level-one heading, a level-two heading, and another level-one heading
- **THEN** the Contents section lists them in that order with indentation reflecting their levels

#### Scenario: Duplicate headings both appear
- **WHEN** a page body contains two headings with the same text
- **THEN** the Contents section shows two entries that navigate to their respective occurrences

#### Scenario: Heading-like lines in code blocks are ignored
- **WHEN** a page body contains `# Not a heading` inside a fenced code block
- **THEN** that line does not appear in the Contents section

### Requirement: Table of contents navigation
Activating a Contents entry with a pointer click or keyboard activation MUST scroll the Read view to that heading and move the Read view cursor or focus to the heading without changing page selection, navigation history, or editor content.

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
The Contents section MUST appear above the Read page body within the readable-width content area, be collapsible through a control exposing its expanded state and accessible name, keep entries in logical focus order, and distinguish levels with indentation or text rather than color alone.

#### Scenario: Section collapses and expands
- **WHEN** the user activates the Contents toggle
- **THEN** the section collapses or expands and the toggle announces its current expanded state

#### Scenario: Entries are accessible controls
- **WHEN** the Contents section is inspected with accessibility tools
- **THEN** each entry exposes an accessible name with its heading text and heading level or position, and the toggle exposes an accessible name and expanded state

#### Scenario: High contrast and large text remain readable
- **WHEN** high-contrast mode or large text is enabled
- **THEN** the Contents toggle, entries, indentation, and focus indicators remain readable and distinguishable

### Requirement: Table of contents refreshes with content and settings
The Contents section MUST refresh when the capability toggle changes or the open page content is re-rendered after editing, so entries and heading navigation targets match the current rendered body.

#### Scenario: Toggling capability refreshes entries
- **WHEN** the user enables or disables the `toc` capability while a page is open in Read view
- **THEN** the Contents section appears or disappears without reopening the page

#### Scenario: Edited headings update entries
- **WHEN** the user edits headings in Edit view and returns to Read view
- **THEN** the Contents section lists the current headings and entries navigate to the current heading positions
