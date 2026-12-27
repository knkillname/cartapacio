# latex-math Specification

## Purpose

Provides an opt-in Markdown math capability that parses inline and display TeX formulas and renders them as accessible, theme-aware embedded elements in Read view.

## Requirements

### Requirement: Toggleable LaTeX math capability
The `math` capability MUST be registered enabled by default, appear in Notebook Settings as an override row labeled `LaTeX Math` with a description of inline `$...$` and display `$$...$$` formulas, and enable formula parsing and rendering in Read view only while enabled.

#### Scenario: Enabled math renders in Read view
- **WHEN** the `math` capability is enabled and the open page contains inline or display math
- **THEN** Read view renders those formulas as typeset math instead of raw delimiters

#### Scenario: Capability is enabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `math` capability resolves active and its Notebook Settings row inherits it enabled

#### Scenario: Disabled math stays literal
- **WHEN** the `math` capability is disabled and the open page contains `$x^2$` and `$$\\sum_i i$$`
- **THEN** Read view displays the formula source as ordinary Markdown text without typesetting it

#### Scenario: Toggling math updates the open page
- **WHEN** the user enables or disables the `math` capability while a page is open in Read view
- **THEN** Read view re-renders the open page with or without typeset formulas without restarting or modifying the note

### Requirement: Parse inline and display math
When the `math` capability is enabled, the parser MUST recognize `$...$` as inline math and `$$...$$` as display math, preserve the raw TeX source on the resulting math nodes, and MUST NOT treat math delimiters inside code spans or fenced or indented code blocks as math.

#### Scenario: Inline formula parses
- **WHEN** a paragraph contains `$a^2 + b^2 = c^2$` while `math` is enabled
- **THEN** the parser produces an inline math node containing `a^2 + b^2 = c^2` within that paragraph

#### Scenario: Display formula parses
- **WHEN** a page contains a `$$\\int_0^1 x^2 dx$$` display math block while `math` is enabled
- **THEN** the parser produces a display math node containing the original TeX source

#### Scenario: Code is not parsed as math
- **WHEN** a page contains `$not math$` inside an inline code span or fenced code block while `math` is enabled
- **THEN** the code span or code block remains literal code and no math node is produced

#### Scenario: Escaped dollar remains text
- **WHEN** a paragraph contains an escaped `\$5` while `math` is enabled
- **THEN** it remains literal text rather than opening a math span

### Requirement: Render math in Read view
Read view MUST render enabled inline math within the surrounding paragraph flow and display math as a centered block between surrounding blocks using scalable vector rendering, preserve selection and interaction with surrounding text and links, and constrain formulas to the readable content width without clipping or page overflow.

#### Scenario: Inline formula flows with text
- **WHEN** a paragraph contains text before and after an inline formula
- **THEN** the formula appears inline between that text with readable baseline alignment

#### Scenario: Display formula is a block
- **WHEN** a page contains display math between two paragraphs
- **THEN** the formula appears as its own centered block separating the paragraphs without showing dollar delimiters

#### Scenario: Wide formula fits the content area
- **WHEN** a display formula is wider than the readable content width
- **THEN** the rendered formula scales or scrolls within the content area without being clipped or expanding the window horizontally

#### Scenario: Surrounding links remain operable
- **WHEN** a paragraph contains an inline formula beside a Markdown link
- **THEN** the link remains clickable and keyboard-activatable and surrounding text remains selectable

### Requirement: Theme and scale math rendering
Rendered formulas MUST use the active theme foreground color and device scale so they remain legible in light, dark, and high-contrast modes and on HiDPI displays, and MUST refresh when the theme or scale changes.

#### Scenario: Dark mode formula is legible
- **WHEN** the application uses a dark style with a light foreground color
- **THEN** rendered formulas use a contrasting foreground that is legible against the dark page background

#### Scenario: High contrast remains readable
- **WHEN** high-contrast mode is enabled
- **THEN** formulas and any fallback notices remain distinguishable against the background without relying on low-contrast colors

#### Scenario: Theme or scale change refreshes rendering
- **WHEN** the effective theme foreground or display scale changes while a page with formulas is open in Read view
- **THEN** visible formulas are rasterized with the new color and scale

### Requirement: Math typography follows Read view tokens
Rendered math MUST use the same active Read-view foreground and background palette as surrounding text, and inline and display formulas MUST scale relative to the Read-view body typography so inline formulas align with the surrounding line while display formulas use a clear block-level scale. Formula rendering MUST refresh when the effective typography size or theme palette changes.

#### Scenario: Inline formula matches surrounding body text
- **WHEN** a paragraph contains text before and after an inline formula
- **THEN** the formula renders at the Read-view body typographic scale with a baseline aligned to the surrounding text rather than a fixed independent pixel size

#### Scenario: Display formula follows document scale
- **WHEN** a page contains a display formula between paragraphs
- **THEN** the formula uses the document display scale, remains centered within the reading column, and stays constrained to the readable content width

#### Scenario: Typography or palette change refreshes formulas
- **WHEN** the system text size, theme palette, or contrast mode changes while a page with formulas is open in Read view
- **THEN** visible formulas refresh with the new typography scale and theme colors without restarting the application

#### Scenario: Formula background assumption follows the active theme
- **WHEN** the active theme uses a background color different from the previous hard-coded light or dark page assumption
- **THEN** rendered formulas and their surrounding context use the active theme foreground and background palette consistently

### Requirement: Accessible formula presentation
Each rendered formula MUST expose the original TeX source as an accessible label or description, MUST remain reachable during keyboard scrolling, and MUST NOT trap keyboard focus away from surrounding content and links.

#### Scenario: Formula exposes TeX description
- **WHEN** a rendered formula is inspected with accessibility tools
- **THEN** its accessible name or description includes the original TeX source

#### Scenario: Keyboard reading continues past formulas
- **WHEN** the user scrolls or moves focus through Read view containing formulas and links with the keyboard
- **THEN** focus and scrolling can continue past each formula without becoming trapped

### Requirement: Cache math renderings
Formula rendering results MUST be cached by TeX source, display mode, theme foreground, effective formula typography size, and scale so unchanged formulas are not re-typeset on every Read view update, while edited, newly themed, or differently scaled formulas produce fresh output.

#### Scenario: Unchanged formula reuses rendering
- **WHEN** Read view re-renders the same page with unchanged math source, theme color, effective typography size, and scale
- **THEN** the cached formula result is reused instead of typesetting it again

#### Scenario: Edited formula renders fresh output
- **WHEN** the user edits a formula in Edit view and returns to Read view
- **THEN** the rendered formula reflects the new TeX source rather than the cached previous formula

### Requirement: Malformed math falls back safely
When TeX cannot be parsed or rendered, Read view MUST display the original formula source as readable text with a concise non-fatal inline notice, keep the rest of the page rendered, and MUST NOT modify the note or prevent Read view from loading.

#### Scenario: Unsupported formula falls back
- **WHEN** a page contains a formula that cannot be parsed or rendered while `math` is enabled
- **THEN** Read view shows the original TeX source with a brief notice and still renders the rest of the page

#### Scenario: Fallback does not modify the note
- **WHEN** Read view shows a malformed formula fallback
- **THEN** the note file remains unchanged and the formula source is still present in Edit view

### Requirement: Refresh math with content and capability changes
When page content changes and Read view re-renders, or when the `math` capability is toggled, inline and display formulas MUST reflect the current editor content and capability state without restarting the application.

#### Scenario: Edited formula updates Read view
- **WHEN** the user changes a formula in Edit view and returns to Read view
- **THEN** the formula is re-parsed and rendered from the current editor content

#### Scenario: Toggling capability falls back or typesets
- **WHEN** the user toggles the `math` capability off and on while a page is open in Read view
- **THEN** formulas switch between literal source and typeset rendering without reopening the page
