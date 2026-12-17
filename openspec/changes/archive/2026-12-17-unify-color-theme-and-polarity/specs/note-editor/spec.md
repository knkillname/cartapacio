# Spec Delta

## MODIFIED Requirements

### Requirement: Read view semantic theme colors
Read view MUST derive text, headings, links, page background, code surfaces, syntax tokens, task markers, and rules from the selected color theme. Automatic MUST use system Adwaita colors with colorblind-safe semantic roles; named themes MUST meet contrast against their page and code surfaces. Color MUST NOT be the only cue, and colors MUST refresh on theme or contrast changes.

#### Scenario: Light and dark themes use matching semantic roles
- **WHEN** the application switches between light and dark styles while Automatic is active and a page is open in Read view
- **THEN** text, secondary text, headings, links, code surfaces, syntax token colors, task marker colors, and rules update to theme-appropriate colors for the active style

#### Scenario: Named color theme applies its complete Read-view palette
- **WHEN** a named color theme is selected and a page is open in Read view
- **THEN** the page background, text, secondary text, headings, links, code surfaces, syntax token colors, task marker colors, and rules use the selected theme's contrast-checked colors

#### Scenario: Colorblind-safe palette keeps roles distinguishable
- **WHEN** a page uses Automatic and contains headings, a language-tagged code block with keywords, types, functions, strings, numbers, and comments, plus pending and completed tasks in light or dark style
- **THEN** headings are blue-tinted, syntax roles use distinct contrast-checked colors, and task markers use red crosses for pending items and green checks for completed items

#### Scenario: Links keep a non-color cue
- **WHEN** a page contains a Markdown link in Read view
- **THEN** the link uses the active theme's link color and remains visibly underlined

#### Scenario: High contrast flattens decoration
- **WHEN** high-contrast mode is enabled while a page is open in Read view with any color theme selected
- **THEN** decorative tints, theme page backgrounds, heading colors, syntax token colors, code-block surfaces, and task marker colors collapse to the active high-contrast foreground and background while emphasis, links, code, task marker shapes, quotes, and rules remain distinguishable through weight, underline, shape, borders, or monospace styling
