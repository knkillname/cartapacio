# page-toc Specification

## Purpose

Provides an opt-in, collapsible Read-view table of contents derived from document headings so readers can inspect and navigate long pages.

## Requirements

### Requirement: Toggleable table of contents
The `toc` capability MUST be registered enabled by default, appear as a `Table of Contents` row in Notebook Settings, and add a collapsible Contents side panel on the right of Read view only when enabled and the document has a heading with text. A header toggle available only when entries exist controls the panel; Contents MUST NOT be embedded in Markdown or shown as a page extra.

#### Scenario: Enabled table of contents appears
- **WHEN** the `toc` capability is enabled and the open page body contains headings
- **THEN** Read view shows a Contents side panel on the right listing those headings and a checked header `Table of Contents` toggle while the Markdown body remains free of TOC widgets

#### Scenario: Capability is enabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `toc` capability resolves active and its Notebook Settings row inherits it enabled

#### Scenario: Page without headings omits section
- **WHEN** the `toc` capability is enabled and the open page body contains no headings
- **THEN** Read view shows no Contents side panel or empty toggle

#### Scenario: Disabled table of contents is absent
- **WHEN** the `toc` capability is disabled for the active notebook in Notebook Settings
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

### Requirement: Table of contents refreshes with content and settings
The Contents side panel MUST refresh when the capability toggle changes or the open page content is re-rendered after editing, so entries and heading navigation targets match the current rendered body.

#### Scenario: Toggling capability refreshes entries
- **WHEN** the user enables or disables the `toc` capability while a page is open in Read view
- **THEN** the Contents side panel and header toggle appear or disappear without reopening the page

#### Scenario: Edited headings update entries
- **WHEN** the user edits headings in Edit view and returns to Read view
- **THEN** the Contents side panel lists the current headings and entries navigate to the current heading positions

### Requirement: Persisted contents panel visibility
The user's Contents side panel visibility MUST persist across application restarts in the app-wide state file as `toc_open`, defaulting to visible when the key is absent or the file falls back to defaults. Only explicit user toggles of the header `Table of Contents` control or the F9 shortcut MUST update the persisted value.

#### Scenario: Defaults to visible without saved state
- **WHEN** no state file exists or it has no `toc_open` key and an open page has headings with the `toc` capability enabled
- **THEN** Read view shows the Contents side panel with the header toggle checked

#### Scenario: Collapsed panel survives restart
- **WHEN** the user hides the Contents side panel with the header toggle, closes the application, and reopens a page with headings while the capability remains enabled
- **THEN** Read view keeps the Contents side panel hidden with the header toggle unchecked

#### Scenario: Expanded panel survives restart
- **WHEN** the user shows a previously hidden Contents side panel, closes the application, and reopens a page with headings
- **THEN** Read view shows the Contents side panel expanded with the header toggle checked

#### Scenario: Toggle persists immediately
- **WHEN** the user toggles the header `Table of Contents` control while a notebook is open
- **THEN** the `toc_open` value in the app-wide state file matches the new visibility without waiting for application exit

#### Scenario: Panel visibility is app-wide
- **WHEN** the user hides the Contents side panel in one notebook and opens another notebook with headings
- **THEN** the Contents side panel remains hidden with the header toggle unchecked

#### Scenario: Transient hiding does not overwrite preference
- **WHEN** the Contents side panel is hidden only because the user enters Edit view, opens a page without headings, opens the Tasks view, or disables the `toc` capability, and the condition later clears
- **THEN** the Contents side panel restores the visibility previously chosen with the header toggle

#### Scenario: Toggling panel visibility leaves capability preference unchanged
- **WHEN** the user hides or shows the Contents side panel with the header toggle
- **THEN** the `toc` capability remains enabled in app preferences and notebook overrides

### Requirement: Contents panel keyboard shortcut
The Contents utility pane MUST toggle on the standard GNOME `F9` shortcut whenever the header `Table of Contents` control is available, updating the same visibility and persisted state as that control. When unavailable, `F9` MUST have no effect. The header toggle tooltip MUST include the shortcut.

#### Scenario: F9 hides the panel
- **WHEN** the Contents side panel is open in Read view with headings and the user presses `F9`
- **THEN** the panel hides, the header toggle becomes unchecked, and `toc_open` is saved as hidden

#### Scenario: F9 shows the panel
- **WHEN** the Contents side panel is hidden in Read view with headings and the user presses `F9`
- **THEN** the panel appears, the header toggle becomes checked, and `toc_open` is saved as visible

#### Scenario: F9 is inactive when the toggle is unavailable
- **WHEN** the user presses `F9` in Edit view, on a page without headings, in the Tasks view, or while the `toc` capability is disabled
- **THEN** no Contents panel appears and the stored `toc_open` value remains unchanged

#### Scenario: Tooltip advertises the shortcut
- **WHEN** the header `Table of Contents` control is inspected
- **THEN** its tooltip includes `F9` while its accessible name remains `Table of Contents`

### Requirement: Adaptive Contents overlay breakpoint
The Contents utility pane MUST switch to an overlay at or below `900sp` while the left navigation sidebar remains visible at those widths, so Contents overlays the Read content instead of squeezing it at medium window sizes. The left sidebar MUST keep its own compact collapse at or below `720sp`.

#### Scenario: Medium width overlays Contents
- **WHEN** the window width is at or below `900sp` but above `720sp`, the left sidebar is visible, and the Contents panel is open
- **THEN** the Contents panel overlays the Read content while the left sidebar remains visible and the header toggle stays checked

#### Scenario: Compact width collapses both panes
- **WHEN** the window width is at or below `720sp`
- **THEN** the left sidebar collapses and the Contents panel behaves as a compact overlay when shown

#### Scenario: Hidden preference stays hidden across widths
- **WHEN** `toc_open` is false and the window width crosses the Contents overlay threshold
- **THEN** the Contents panel stays hidden and no toggle pressed state changes

### Requirement: Resources view hides table of contents
When the temporary Resources mode is active, the Contents side panel and its header toggle MUST be hidden and `F9` MUST have no effect. This hiding MUST be transient and MUST NOT overwrite the stored `toc_open` visibility; returning to Read view restores the previously chosen visibility when headings and the capability remain available.

#### Scenario: Resources mode hides the Contents panel and toggle
- **WHEN** a page with headings and the `toc` capability enabled is switched to Resources mode
- **THEN** the Contents side panel and its header toggle are hidden while the page's Resource Explorer is shown

#### Scenario: F9 is inert in Resources mode
- **WHEN** Resources mode is active and the user presses `F9`
- **THEN** no Contents panel appears and the stored `toc_open` value remains unchanged

#### Scenario: Returning to Read restores stored visibility
- **WHEN** the user leaves Resources mode and returns to Read view with headings and the capability still enabled
- **THEN** the Contents panel restores the visibility previously chosen with the header toggle or `F9`
