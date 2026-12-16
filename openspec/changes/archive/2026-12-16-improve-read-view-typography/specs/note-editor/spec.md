# Spec Delta

## ADDED Requirements

### Requirement: Read view measure and vertical rhythm
Read view MUST constrain rendered body text to a comfortable reading measure of roughly 45–75 characters per line with generous page margins and MUST apply relaxed body leading and consistent vertical spacing between paragraphs, headings, lists, and embedded blocks. Edit view MUST keep a wider source-editing width without reducing Read-view readability.

#### Scenario: Wide window keeps a readable measure
- **WHEN** the window is widened beyond a comfortable reading width while a page is open in Read view
- **THEN** the body text remains in a constrained column within the comfortable character measure with generous margins on both sides

#### Scenario: Narrow window adapts without clipping
- **WHEN** the window is narrowed to a compact width while a page is open in Read view
- **THEN** the reading column shrinks with the available width without horizontal clipping or page overflow

#### Scenario: Body leading and block spacing remain relaxed
- **WHEN** a page contains consecutive paragraphs, headings, lists, and embedded blocks
- **THEN** wrapped lines have relaxed leading, blocks are separated by consistent spacing, and headings have more space above than below

### Requirement: Read view typographic hierarchy and emphasis
Read view MUST use the system sans-serif font for body text and headings and the system monospace font for code, with relative sizes that respond to system large-text settings and no hard-coded point sizes. H1–H3 MUST use clearly distinct size steps, H4–H6 MUST remain distinguishable at body scale through weight or color, and emphasis MUST NOT use synthesized oblique faces.

#### Scenario: Top-level headings form distinct steps
- **WHEN** a page contains H1, H2, and H3 headings near body text
- **THEN** each heading level is visibly larger than the next at clearly separated relative sizes and uses stronger weight than body text

#### Scenario: Deep headings stay distinguishable at body scale
- **WHEN** a page contains H4, H5, and H6 headings interleaved with body text
- **THEN** each heading remains identifiable through weight or color without using near-duplicate font sizes

#### Scenario: Emphasis avoids synthetic oblique faces
- **WHEN** a page contains emphasized Markdown text while the system sans-serif family has no true italic face
- **THEN** Read view distinguishes the emphasis without rendering a synthesized oblique face and without making it identical to strong text

#### Scenario: Large text settings scale typography relatively
- **WHEN** the system large-text setting changes while a page is open in Read view
- **THEN** body text, headings, and code scale relative to the system text size while preserving the hierarchy and readable measure

### Requirement: Read view semantic theme colors
Read view MUST derive a restrained semantic palette from the active libadwaita theme for primary text, secondary text, links, subtle code surfaces, and borders or rules. Color MUST NEVER be the only carrier of meaning, links MUST remain underlined, and the palette MUST refresh when the system theme or contrast mode changes.

#### Scenario: Light and dark themes use matching semantic roles
- **WHEN** the application switches between light and dark styles while a page is open in Read view
- **THEN** text, secondary text, links, code surfaces, and rules update to theme-appropriate colors for the active style

#### Scenario: Links keep a non-color cue
- **WHEN** a page contains a Markdown link in Read view
- **THEN** the link uses the theme accent color and remains visibly underlined

#### Scenario: High contrast flattens decoration
- **WHEN** high-contrast mode is enabled while a page is open in Read view
- **THEN** decorative tints collapse to the high-contrast foreground and background while emphasis, links, code, quotes, and rules remain distinguishable through weight, underline, borders, or monospace styling

### Requirement: Read view block treatments
Read view MUST render code spans and code blocks with the system monospace font and a subtle theme surface, block quotes with an inset left rule, list markers in secondary ink with hanging indentation, and thematic breaks as a rendered horizontal rule rather than literal repeated characters.

#### Scenario: Code spans and blocks use mono and a subtle surface
- **WHEN** a page contains inline code and a fenced or indented code block
- **THEN** both use the system monospace font, the block is visually separated by a subtle theme surface and inset, and its text remains selectable

#### Scenario: Quotes and lists use structural cues
- **WHEN** a page contains a block quote and nested lists
- **THEN** the quote is marked by an inset left rule and the list markers use secondary ink with hanging indentation at each nesting depth

#### Scenario: Thematic break renders as a rule
- **WHEN** a page contains a Markdown thematic break
- **THEN** Read view displays a horizontal rule widget rather than repeated box-drawing characters, without changing document text offsets or heading navigation
