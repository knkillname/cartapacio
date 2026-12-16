# Spec Delta

## MODIFIED Requirements

### Requirement: Read view typographic hierarchy and emphasis
Read view MUST use the system sans-serif font for body text and headings and the system monospace font for code, with relative sizes that respond to system large-text settings and no hard-coded point sizes. H1–H3 MUST use clearly distinct size steps, H4–H6 MUST remain distinguishable at body scale through weight or color, and emphasis MUST NOT use italic, oblique, or synthesized oblique faces.

#### Scenario: Top-level headings form distinct steps
- **WHEN** a page contains H1, H2, and H3 headings near body text
- **THEN** each heading level is visibly larger than the next at clearly separated relative sizes and uses stronger weight than body text

#### Scenario: Deep headings stay distinguishable at body scale
- **WHEN** a page contains H4, H5, and H6 headings interleaved with body text
- **THEN** each heading remains identifiable through weight or color without using near-duplicate font sizes

#### Scenario: Emphasis avoids synthetic oblique faces
- **WHEN** a page contains emphasized Markdown text in any system font configuration, including when no true italic face is available
- **THEN** Read view distinguishes the emphasis with a non-italic medium weight and secondary ink without rendering an italic, oblique, or synthesized oblique face and without making it identical to strong text

#### Scenario: Large text settings scale typography relatively
- **WHEN** the system large-text setting changes while a page is open in Read view
- **THEN** body text, headings, and code scale relative to the system text size while preserving the hierarchy and readable measure

### Requirement: Read view semantic theme colors
Read view MUST derive a colorblind-safe semantic palette from the active libadwaita theme for text, secondary text, blue-tinted headings, links, code surfaces, syntax tokens, task markers, and rules. Text and semantic tokens MUST meet accessible contrast against their active surface. Color MUST NOT be the only meaning cue: links stay underlined, task markers keep distinct shapes, syntax keywords keep a weight cue, and the palette MUST refresh on theme or contrast changes.

#### Scenario: Light and dark themes use matching semantic roles
- **WHEN** the application switches between light and dark styles while a page is open in Read view
- **THEN** text, secondary text, blue-tinted headings, links, code surfaces, syntax token colors, task marker colors, and rules update to theme-appropriate colors for the active style

#### Scenario: Colorblind-safe palette keeps roles distinguishable
- **WHEN** a page contains headings, a language-tagged code block with keywords, types, functions, strings, numbers, and comments, plus pending and completed tasks in light or dark style
- **THEN** headings are blue-tinted, syntax roles use distinct contrast-checked colors drawn from colorblind-safe blue, orange, purple, vermillion, and bluish-green anchors, and task markers use red crosses for pending items and green checks for completed items

#### Scenario: Links keep a non-color cue
- **WHEN** a page contains a Markdown link in Read view
- **THEN** the link uses the theme accent color and remains visibly underlined

#### Scenario: High contrast flattens decoration
- **WHEN** high-contrast mode is enabled while a page is open in Read view
- **THEN** decorative tints, heading colors, syntax token colors, and task marker colors collapse to the high-contrast foreground and background while emphasis, links, code, task marker shapes, quotes, and rules remain distinguishable through weight, underline, shape, borders, or monospace styling

## ADDED Requirements

### Requirement: Read view code syntax highlighting
Read view MUST syntax-highlight fenced code blocks whose info string names a supported language using semantic token roles for keywords, types, functions, strings, numbers, and comments, without changing the source text or note bytes. Language-less, indented, or unsupported-language code blocks MUST fall back to plain monospace code on the shared code surface, and syntax highlighting MUST use only the active Read-view palette and monospace typography.

#### Scenario: Supported fenced code block highlights
- **WHEN** a page contains a fenced code block tagged with a supported language such as `rust`, `python`, `javascript`, `typescript`, `json`, `yaml`, `toml`, `bash`, `c`, `cpp`, `java`, `kotlin`, `go`, `sql`, or `ruby`
- **THEN** Read view renders the exact code text with semantic syntax token colors and non-color weight cues on the code block surface

#### Scenario: Unknown or untagged code falls back to plain code
- **WHEN** a code block is indented, has no info string, or names an unsupported language
- **THEN** Read view renders its exact text as plain monospace code without syntax token coloring or error messaging

#### Scenario: Syntax highlighting preserves text and offsets
- **WHEN** Read view renders a syntax-highlighted code block with surrounding headings, links, math, or task markers
- **THEN** selecting and copying the code yields its original characters, heading metadata offsets remain correct, and surrounding interactions continue to work
