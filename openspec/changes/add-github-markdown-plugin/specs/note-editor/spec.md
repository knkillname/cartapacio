# Spec Delta

## MODIFIED Requirements

### Requirement: Read view Markdown rendering
Read view MUST render the note body using strict CommonMark rules, excluding YAML front matter from display and leaving CamelCase text as plain text; explicitly enabled capabilities and the active GitHub Markdown plugin MAY add declared embedded Markdown elements or syntax extensions inside the rendered body without changing the note file. When the GitHub Markdown plugin is disabled or unavailable, bare URLs and GitHub-only syntax MUST fall back to plain text or ordinary Markdown.

#### Scenario: Standard Markdown renders in Read view
- **WHEN** the page body contains headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** Read view displays each construct with its standard Markdown visual structure

#### Scenario: Front matter and CamelCase stay out of links
- **WHEN** the note has YAML front matter and its body contains `SomePageName` or, while the GitHub Markdown plugin is disabled or unavailable, a bare URL
- **THEN** Read view omits the front matter metadata and displays those words as plain text rather than links

#### Scenario: Enabled capability extends Read view
- **WHEN** an optional Read-view capability or the GitHub Markdown plugin is enabled for the notebook in Notebook Settings and the page uses its supported syntax or triggers its embedded document contribution
- **THEN** Read view includes that capability's or plugin's declared element inside the rendered Markdown document alongside the strict Markdown baseline

#### Scenario: Edit view remains raw Markdown
- **WHEN** the user switches to Edit view with optional capabilities or the GitHub Markdown plugin enabled
- **THEN** the editor shows only the original raw Markdown source including GitHub-only syntax, excluding front matter and rendered widgets

#### Scenario: GitHub Markdown renders in Read view
- **WHEN** the GitHub Markdown plugin is active and the page contains GitHub alerts, footnotes, strikethrough, autolink literals, safe HTML, or emoji shortcodes
- **THEN** Read view renders their corresponding elements while preserving selection and the original note bytes
