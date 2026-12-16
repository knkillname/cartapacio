# Spec Delta

## MODIFIED Requirements

### Requirement: Read view semantic theme colors
Read view MUST derive a semantic palette from the active libadwaita theme and selected Markdown reading theme for text, headings, links, code surfaces, syntax tokens, task markers, and rules. The default reading theme MUST remain colorblind-safe; named themes MUST meet contrast against active surfaces. Color MUST NOT be the only meaning cue: links stay underlined, tasks keep distinct shapes, keywords keep a weight cue, and colors MUST refresh on theme or contrast changes.

#### Scenario: Light and dark themes use matching semantic roles
- **WHEN** the application switches between light and dark styles while a page is open in Read view
- **THEN** text, secondary text, headings, links, code surfaces, syntax token colors, task marker colors, and rules update to theme-appropriate colors for the active style and selected reading theme

#### Scenario: Colorblind-safe palette keeps roles distinguishable
- **WHEN** a page uses the default reading theme and contains headings, a language-tagged code block with keywords, types, functions, strings, numbers, and comments, plus pending and completed tasks in light or dark style
- **THEN** headings are blue-tinted, syntax roles use distinct contrast-checked colors, and task markers use red crosses for pending items and green checks for completed items

#### Scenario: Links keep a non-color cue
- **WHEN** a page contains a Markdown link in Read view
- **THEN** the link uses the theme accent color and remains visibly underlined

#### Scenario: High contrast flattens decoration
- **WHEN** high-contrast mode is enabled while a page is open in Read view with any reading theme selected
- **THEN** decorative tints, heading colors, syntax token colors, code-block surfaces, and task marker colors collapse to the high-contrast foreground and background while emphasis, links, code, task marker shapes, quotes, and rules remain distinguishable through weight, underline, shape, borders, or monospace styling
