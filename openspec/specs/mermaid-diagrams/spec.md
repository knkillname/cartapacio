# mermaid-diagrams Specification

## Purpose

Provides an opt-in Markdown capability that renders fenced Mermaid code blocks as accessible, theme-aware diagrams in Read view.

## Requirements

### Requirement: Toggleable Mermaid capability
The `mermaid` capability MUST be registered enabled by default, appear in Notebook Settings as an override row labeled `Mermaid Diagrams` with a description of fenced diagram rendering, and render fenced Mermaid blocks as diagrams in Read view only while enabled.

#### Scenario: Enabled Mermaid block renders
- **WHEN** the `mermaid` capability is enabled and the open page contains a fenced `mermaid` code block
- **THEN** Read view displays a rendered diagram instead of the code block source

#### Scenario: Capability is enabled by default
- **WHEN** no notebook override exists and global defaults apply
- **THEN** the `mermaid` capability resolves active and its Notebook Settings row inherits it enabled

#### Scenario: Disabled Mermaid block remains code
- **WHEN** the `mermaid` capability is disabled and the open page contains a fenced `mermaid` code block
- **THEN** Read view displays the original fenced source as an ordinary code block

#### Scenario: Edit view always shows source
- **WHEN** the user enters Edit view while the `mermaid` capability is enabled
- **THEN** the editor shows the original fenced Mermaid Markdown source without diagram widgets

#### Scenario: Toggling Mermaid updates the open page
- **WHEN** the user enables or disables the `mermaid` capability while a page with Mermaid blocks is open in Read view
- **THEN** Read view re-renders those blocks between code blocks and diagrams without restarting or modifying the note

### Requirement: Recognize Mermaid fenced code blocks
When the `mermaid` capability is enabled, Read view MUST treat a fenced code block whose trimmed info string equals `mermaid` case-insensitively as a Mermaid diagram source and MUST leave fenced blocks with other info strings as ordinary code blocks.

#### Scenario: Lowercase fence is recognized
- **WHEN** a Read view page contains a fenced block opened with ```` ```mermaid ````
- **THEN** that block is rendered as a Mermaid diagram when the capability is enabled

#### Scenario: Case and surrounding whitespace are ignored
- **WHEN** a fenced block info string is `Mermaid` or has surrounding whitespace around `mermaid`
- **THEN** it is recognized as a Mermaid diagram source

#### Scenario: Other languages stay code
- **WHEN** a page contains fenced blocks with `javascript`, `text`, or no language info string
- **THEN** those blocks remain ordinary code blocks even when `mermaid` is enabled

### Requirement: Render diagrams in Read view
Read view MUST render enabled Mermaid blocks as scalable embedded diagrams in the document flow, constrain them to the readable content width without clipping or horizontal window overflow, preserve selection and interaction with surrounding content, and MUST NOT write image files beside the note.

#### Scenario: Diagram replaces code block
- **WHEN** a supported Mermaid block is rendered in Read view
- **THEN** the diagram appears at that block position between the surrounding Markdown content without showing the Mermaid source

#### Scenario: Wide diagram fits the content area
- **WHEN** a rendered diagram is wider than the readable content width
- **THEN** it scales or scrolls within the content area without clipping or expanding the window horizontally

#### Scenario: Surrounding content remains usable
- **WHEN** a rendered diagram sits between a heading and a Markdown link
- **THEN** the heading remains in place, the link remains clickable and keyboard-activatable, and text around the diagram remains selectable

#### Scenario: No files are created beside notes
- **WHEN** a Mermaid diagram is rendered in Read view
- **THEN** no image, cache, or derivative file is created in the notebook folder

### Requirement: Theme and scale diagram rendering
Rendered diagrams MUST use colors and background appropriate for the active light, dark, or high-contrast theme and the active device scale, and MUST refresh when the theme or scale changes.

#### Scenario: Dark mode diagram is legible
- **WHEN** the application uses a dark style while a Mermaid diagram is open in Read view
- **THEN** diagram text, lines, and backgrounds use contrasting theme-appropriate colors that remain legible

#### Scenario: High contrast remains readable
- **WHEN** high-contrast mode is enabled
- **THEN** diagram labels and edges and any fallback notices remain distinguishable against the page background without relying on low-contrast colors

#### Scenario: Theme or scale change refreshes diagrams
- **WHEN** the effective theme or display scale changes while a page with Mermaid diagrams is open in Read view
- **THEN** visible diagrams are re-rendered and rasterized with the new theme and scale

### Requirement: Diagram typography follows Read view tokens
Rendered Mermaid diagrams MUST use the active system UI font family for diagram labels and the same active Read-view foreground, background, and semantic palette as surrounding content. Diagram typography and colors MUST refresh when the system font, text size, theme, contrast mode, or display scale changes.

#### Scenario: Diagram labels use the system UI font
- **WHEN** a Mermaid diagram is rendered in Read view
- **THEN** its labels use the active system UI font family instead of a fixed generic sans-serif family

#### Scenario: Diagram palette matches the surrounding page
- **WHEN** the application uses a light, dark, or high-contrast theme while a Mermaid diagram is open in Read view
- **THEN** the diagram background matches the active Read-view background and its text, lines, and fills use the corresponding semantic theme palette without relying on low-contrast colors

#### Scenario: Typography or theme change refreshes diagrams
- **WHEN** the system font family, text size, theme, contrast mode, or display scale changes while a page with a Mermaid diagram is open in Read view
- **THEN** the visible diagram is re-rendered with the new font family, palette, and scale without restarting the application

### Requirement: Accessible diagram presentation
Each rendered Mermaid diagram MUST expose an accessible name or description derived from its Mermaid source or diagram type, MUST remain reachable during keyboard scrolling, and MUST NOT trap keyboard focus or provide pointer-only interaction.

#### Scenario: Diagram exposes source description
- **WHEN** a rendered Mermaid diagram is inspected with accessibility tools
- **THEN** its accessible name or description identifies it as a Mermaid diagram and includes its diagram type or source summary

#### Scenario: Keyboard scrolling continues past diagrams
- **WHEN** the user scrolls through Read view containing Mermaid diagrams and links with the keyboard
- **THEN** scrolling and focus move past each diagram without becoming trapped

### Requirement: Cache Mermaid renderings
Rendered Mermaid results MUST be cached by Mermaid source, theme colors, font family, and scale so unchanged diagrams are not re-rendered on every Read view update, while edited, newly themed, or differently scaled blocks produce fresh output.

#### Scenario: Unchanged diagram reuses rendering
- **WHEN** Read view re-renders the same page with unchanged Mermaid source, theme colors, font family, and scale
- **THEN** the cached diagram result is reused instead of rendering it again

#### Scenario: Edited diagram renders fresh output
- **WHEN** the user edits a Mermaid block in Edit view and returns to Read view
- **THEN** the displayed diagram reflects the new source rather than the cached previous diagram

### Requirement: Malformed or unsupported diagrams fall back safely
When Mermaid source cannot be parsed or uses an unsupported diagram type, Read view MUST display the original fenced code block with a concise non-fatal inline notice, keep the rest of the page rendered, and MUST NOT modify the note or prevent Read view from loading.

#### Scenario: Invalid Mermaid falls back to code
- **WHEN** a fenced `mermaid` block contains invalid syntax while `mermaid` is enabled
- **THEN** Read view shows the original code block with a brief notice and still renders the rest of the page

#### Scenario: Unsupported diagram type falls back
- **WHEN** a fenced Mermaid block uses a diagram type the renderer does not support
- **THEN** Read view shows the original code block with a brief notice without crashing or hanging

#### Scenario: Fallback does not modify the note
- **WHEN** Read view shows a Mermaid fallback
- **THEN** the note file remains unchanged and the fence source is still present in Edit view

### Requirement: Refresh Mermaid rendering with content and capability changes
When page content changes and Read view re-renders, or when the `mermaid` capability is toggled, Mermaid blocks MUST reflect the current editor content and capability state without restarting the application.

#### Scenario: Edited diagram updates Read view
- **WHEN** the user changes a Mermaid block in Edit view and returns to Read view
- **THEN** the diagram is re-rendered from the current editor content

#### Scenario: Toggling capability switches between diagram and code
- **WHEN** the user toggles the `mermaid` capability off and on while a page is open in Read view
- **THEN** blocks switch between ordinary code blocks and rendered diagrams without reopening the page
