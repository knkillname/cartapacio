# Spec Delta

## MODIFIED Requirements

### Requirement: Read-first page view
Opening an existing page MUST show the rendered Read view by default instead of the Markdown editor. Read view MUST render the page body using strict Markdown rules with enabled capability contributions and the page title shown as a static heading above it.

#### Scenario: Existing page opens rendered
- **WHEN** the user opens a readable `.md` page from the sidebar, history, or a link
- **THEN** the content area shows the Read view with the static title heading and rendered Markdown body instead of the source editor

#### Scenario: Navigation resets to Read
- **WHEN** the user is in Edit view and opens a different existing page after pending changes flush
- **THEN** the newly opened page is shown in Read view

#### Scenario: In-place page change preserves mode
- **WHEN** the open page is renamed or moved while the user is in Read or Edit view
- **THEN** the same page remains open in the same view mode

### Requirement: Read view Markdown rendering
Read view MUST render the note body using strict CommonMark rules, excluding YAML front matter from display and leaving CamelCase or bare-URL text as plain text; explicitly enabled capabilities MAY add declared Read-view elements, page extras, or syntax extensions without changing the note file.

#### Scenario: Standard Markdown renders in Read view
- **WHEN** the page body contains headings, lists, emphasis, code blocks, blockquotes, and standard Markdown links
- **THEN** Read view displays each construct with its standard Markdown visual structure

#### Scenario: Front matter and CamelCase stay out of links
- **WHEN** the note has YAML front matter and its body contains `SomePageName` or a bare URL
- **THEN** Read view omits the front matter metadata and displays those words as plain text rather than links

#### Scenario: Enabled capability extends Read view
- **WHEN** an optional Read-view capability is enabled in Preferences and the page uses its supported syntax
- **THEN** Read view includes that capability's declared page extras or preview elements alongside the strict Markdown baseline

#### Scenario: Edit view remains raw Markdown
- **WHEN** the user switches to Edit view with optional capabilities enabled
- **THEN** the editor shows only the original Markdown source excluding front matter and capability-rendered widgets
