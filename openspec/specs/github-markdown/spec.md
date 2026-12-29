# github-markdown Specification

## Purpose

Provides an optional first-party GitHub Markdown rendering profile with GitHub Flavored Markdown extensions, alerts, footnotes, sanitized safe HTML, and offline emoji shortcodes, with safe fallback when disabled.

## Requirements

### Requirement: GitHub Markdown profile and fallback
The active `github-markdown` plugin MUST enable GitHub-style Markdown parsing and Read-view rendering in addition to existing CommonMark and enabled capabilities. When the plugin is disabled or unavailable, GitHub-only syntax MUST remain ordinary Markdown or literal text, and note bytes and front matter MUST remain unchanged.

#### Scenario: GitHub extensions render while active
- **WHEN** the `github-markdown` plugin is active and a note contains strikethrough, an autolink literal, a footnote, or a GitHub alert
- **THEN** Read view renders the corresponding semantic elements while preserving the note file bytes

#### Scenario: Existing capabilities compose with GitHub Markdown
- **WHEN** the plugin is active alongside enabled Tables, LaTeX Math, Mermaid, TOC, or task-list rendering
- **THEN** those existing features continue to render and the GitHub syntax uses the same page and theme context

#### Scenario: Disabled plugin preserves literal syntax
- **WHEN** the plugin is disabled or unavailable and a note contains GitHub-only syntax
- **THEN** alerts remain ordinary blockquotes with their marker text, strikethrough and footnotes remain literal text, autolink literals remain plain text, and no note file changes

### Requirement: GFM strikethrough and autolink literals
While the plugin is active, Read view MUST render GFM-compliant strikethrough and extended autolink literals for `www.`, `http://`, `https://`, and email addresses according to GitHub delimiter and punctuation rules, without autolinking inside code spans, code blocks, or existing explicit link destinations.

#### Scenario: Strikethrough renders semantically
- **WHEN** a note contains valid GFM strikethrough text
- **THEN** Read view displays crossed-out text with an accessible semantic element and no source modification

#### Scenario: Autolink literals become external links
- **WHEN** the plugin is active and a note contains a valid bare web address or email address outside code and explicit links
- **THEN** Read view displays it as a link whose activation uses the external-opener allowlist, while trailing punctuation remains outside the link

#### Scenario: Code and explicit links are not autolinked
- **WHEN** a bare URL appears inside an inline code span, fenced code block, or explicit Markdown link label/destination
- **THEN** no autolink literal is created inside that code or explicit link

### Requirement: GitHub alerts
While the plugin is active, blockquotes beginning with GitHub alert markers `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, and `[!CAUTION]` MUST render as semantic alert callouts with localized titles, distinct non-color cues, and normal block Markdown content inside. Other blockquote markers MUST remain ordinary blockquotes.

#### Scenario: Supported alert types render as callouts
- **WHEN** the plugin is active and a note contains any supported GitHub alert blockquote with paragraphs, lists, or inline Markdown inside
- **THEN** Read view renders a semantic callout with the corresponding alert type, icon and localized title, and renders the alert body as Markdown

#### Scenario: Unknown alert marker falls back to blockquote
- **WHEN** a blockquote starts with an unsupported marker or alert text outside the supported marker form
- **THEN** Read view renders an ordinary blockquote preserving the original marker text

#### Scenario: Disabled plugin keeps alert syntax visible
- **WHEN** the plugin is disabled and a note contains a GitHub alert blockquote
- **THEN** Read view renders an ordinary blockquote containing the original `[!TYPE]` text and note bytes are unchanged

### Requirement: Footnotes
While the plugin is active, GitHub footnote definitions and references MUST render as numbered references in first-reference order with a footnotes section containing back-references, accessible labels, and block Markdown content. Missing definitions and unreferenced definitions MUST fail safely without losing source text.

#### Scenario: Footnote reference and definition render
- **WHEN** the plugin is active and a note contains matching `[^label]` references and definitions
- **THEN** Read view renders numbered superscript references and a footnotes section in first-reference order with working back-references

#### Scenario: Missing or malformed footnote stays literal
- **WHEN** a reference has no matching definition or a definition is malformed or appears inside code
- **THEN** the source remains visible as literal text without throwing or rewriting the note

#### Scenario: Footnote controls are accessible
- **WHEN** footnote references and back-references are rendered
- **THEN** each control is keyboard-operable, exposes an accessible name identifying its number or destination, and remains distinguishable without color alone

### Requirement: Sanitized GitHub-style HTML
While the plugin is active, raw HTML in note bodies MUST render only through a safe allowlist of non-executable markup and attributes. Scripts, event handlers, styles, forms, frames, embedded media, external resource loads, and unsafe URL schemes MUST be rejected or escaped, and no HTML may execute or fetch remote resources.

#### Scenario: Safe HTML subset renders
- **WHEN** the plugin is active and a note contains allowlisted safe HTML such as a disclosure/details structure or basic inline semantic markup
- **THEN** Read view renders the sanitized equivalent without executing scripts or fetching resources

#### Scenario: Unsafe HTML is neutralized
- **WHEN** a note contains script tags, event-handler attributes, style attributes, forms, frames, media, or `javascript:`/`data:` URLs
- **THEN** Read view displays safe escaped text or an allowed sanitized representation, executes nothing, and makes no network request

#### Scenario: Disabled plugin escapes raw HTML
- **WHEN** the plugin is disabled and a note contains raw HTML
- **THEN** Read view displays the raw markup as escaped text and leaves note bytes unchanged

### Requirement: Offline emoji shortcodes
While the plugin is active, known GitHub emoji shortcodes written as `:shortcode:` MUST resolve to bundled Unicode emoji outside code spans, code blocks, URLs, and explicit raw HTML attributes. Unknown shortcodes MUST remain literal, and no remote emoji map or image service may be accessed.

#### Scenario: Known emoji shortcode resolves
- **WHEN** the plugin is active and a note contains a known `:shortcode:` emoji token in normal text
- **THEN** Read view displays the corresponding Unicode emoji with accessible text semantics

#### Scenario: Unknown or code-context shortcodes stay literal
- **WHEN** a shortcode is unknown, inside code, inside a URL, or inside reserved raw HTML attributes
- **THEN** it remains literal text and is not replaced

#### Scenario: Emoji rendering stays offline
- **WHEN** emoji shortcodes are parsed and rendered
- **THEN** the application uses only bundled data and makes no network or filesystem requests outside the notebook

### Requirement: Accessible themed GitHub Markdown rendering
GitHub alerts, footnotes, strikethrough, sanitized HTML, and emoji MUST follow the active color theme, high-contrast mode, and large-text settings, expose semantic roles and accessible names, and use non-color cues for alert type and link/control state.

#### Scenario: Alert and footnote presentation follows appearance settings
- **WHEN** the user changes the color theme, high-contrast mode, or text scale while GitHub Markdown elements are displayed
- **THEN** alerts, footnotes, semantic markup, and controls refresh with readable contrast and structural cues without relying on color alone

#### Scenario: Keyboard interaction remains complete
- **WHEN** a user navigates GitHub alerts, footnote references, footnote back-references, or safe details controls with the keyboard
- **THEN** every interactive control is reachable in logical order, exposes its accessible name and state, and activates with standard keyboard keys
