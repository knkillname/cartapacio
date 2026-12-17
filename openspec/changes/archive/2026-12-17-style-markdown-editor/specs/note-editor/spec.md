# Spec Delta

## ADDED Requirements

### Requirement: Edit view styles raw CommonMark source
Edit view MUST style supported CommonMark constructs in place while every source character stays visible and editable in the active system monospace font at one stable size. Markers MUST be subdued; headings, strong, emphasis, quotes, lists, task markers, and thematic breaks MUST get semantic cues without changing note bytes. No syntax beyond strict CommonMark and task lists is added.

#### Scenario: Inline constructs styled with visible markers
- **WHEN** a page body contains headings, strong emphasis, emphasis, inline code, and links in Edit view
- **THEN** the content is styled with semantic visual cues while all Markdown markers remain visible, subdued, and editable with the original buffer text unchanged

#### Scenario: Headings keep body size
- **WHEN** a page contains headings from H1 through H6 in Edit view
- **THEN** each heading stays at the same monospace text size as body text and is distinguished by weight and heading color with its `#` markers subdued

#### Scenario: Emphasis uses true italic with non-oblique fallback
- **WHEN** a page contains emphasized text in Edit view
- **THEN** it renders with a non-synthesized italic or designed oblique face only when the active monospace family provides one; otherwise it renders with medium weight and secondary ink without an italic, oblique, or synthesized oblique face

#### Scenario: Block constructs styled in place
- **WHEN** a page contains block quotes, ordered or unordered lists, task markers, thematic breaks, and fenced or indented code blocks in Edit view
- **THEN** each construct receives its semantic visual cue while all source markers remain visible and editable

#### Scenario: Incomplete markup stays plain while typing
- **WHEN** the user types an incomplete construct such as an unclosed emphasis span or code fence in Edit view
- **THEN** the incomplete text appears as plain source text until the parser recognizes a complete construct, and the buffer content is never rewritten

### Requirement: Edit view code syntax highlighting
Edit view MUST render code spans and code blocks on the active theme's code surfaces. Fenced code blocks whose info string names a supported language MUST reuse the Read-view semantic syntax token roles, while untagged, indented, or unsupported-language blocks MUST fall back to plain monospace code on the same surface without changing source text.

#### Scenario: Supported fenced block highlights
- **WHEN** a page body contains a fenced code block tagged with a supported language in Edit view
- **THEN** its code is shown with the active theme's code-block surface and semantic syntax token colors while the fence markers remain visible and subdued

#### Scenario: Inline code and unsupported blocks fall back cleanly
- **WHEN** a page body contains an inline code span, an indented code block, or a fenced block with an unsupported or missing language in Edit view
- **THEN** each renders as plain monospace text on the active code surface without syntax token coloring or error messaging

#### Scenario: Code selection and copy preserve source
- **WHEN** the user selects and copies text from a styled code span or code block in Edit view
- **THEN** the copied text matches the original source characters exactly

### Requirement: Edit view link presentation and activation
Edit view MUST style CommonMark link labels with the active theme link color and underline and their destinations with subdued styling. A normal click MUST keep placing the editing cursor, while `Ctrl+Click` on a valid link MUST open its target using the same resolution as Read view. Broken links MUST remain distinguishable without relying on color alone.

#### Scenario: Ctrl+Click opens a valid link
- **WHEN** the user holds `Ctrl` and clicks a link with an existing page, asset, or valid external destination in Edit view
- **THEN** the link opens using the same navigation or external-resolution path as Read view

#### Scenario: Normal click keeps editing
- **WHEN** the user clicks a link or its destination without `Ctrl` in Edit view
- **THEN** the cursor moves to the clicked position for editing and no navigation occurs

#### Scenario: Broken link keeps a non-color cue
- **WHEN** a link destination is missing, escaping, or otherwise broken in Edit view
- **THEN** the link uses the broken-link underline cue and `Ctrl+Click` does not navigate away from the open page

### Requirement: Edit view styling follows theme and accessibility settings
Edit view styles MUST derive from the active color theme, high-contrast state, system monospace font, and text scale, and MUST refresh when those settings change while a page is open. High-contrast mode MUST keep constructs distinguishable through weight, underline, surfaces, or borders rather than color alone, and style refreshes MUST preserve the editing cursor and scroll position.

#### Scenario: Theme change refreshes editor styling
- **WHEN** the user switches the color theme while a page is open in Edit view
- **THEN** editor surfaces, headings, links, code colors, and syntax tokens update to the new theme while the buffer content, cursor, and scroll position stay unchanged

#### Scenario: High contrast retains non-color cues
- **WHEN** high-contrast mode is active in Edit view
- **THEN** headings, emphasis, strong text, links, code surfaces, and syntax remain distinguishable through weight, underline, surfaces, or borders while text remains readable

#### Scenario: Monospace font and scale change preserve editing state
- **WHEN** the system monospace font or text scale changes while a page is open in Edit view
- **THEN** editor text and styled spans update to the new metrics without losing the editing cursor or scroll position
