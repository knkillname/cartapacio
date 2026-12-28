# reading-themes Specification

## Purpose
Provide app-wide Adwaita-inspired appearance choices and Markdown-only reading color themes that remain accessible, contrast-checked, and persisted outside notebooks.

## Requirements

### Requirement: Persisted app preferences remain backward compatible
The versioned `preferences.conf` store MUST persist the color-theme key alongside capability and plugin toggles, resolve missing keys or legacy files to defaults, reject malformed values safely, and ignore unknown identifiers without failing startup.

#### Scenario: Version-2 preferences round trip
- **WHEN** the user selects any color theme and saves preferences
- **THEN** the store writes the version-2 format with the `color-theme` key and restores the same selection on restart without modifying notebook files

#### Scenario: Legacy preferences still load
- **WHEN** an existing version-1 preferences file contains only capability or plugin toggles, or lacks a version-2 color-theme key
- **THEN** those toggles load as before and the color theme resolves to `Automatic`

#### Scenario: Legacy named themes win over legacy appearance
- **WHEN** a version-1 preferences file contains a named reading theme together with an appearance value
- **THEN** the named theme becomes the color theme and determines the application polarity while capability and plugin toggles are preserved

#### Scenario: Legacy adaptive or missing themes migrate to Automatic
- **WHEN** a version-1 preferences file contains `colorblind-safe` or no reading theme, regardless of its legacy appearance value
- **THEN** the color theme becomes `Automatic`, the legacy appearance is ignored, and capability and plugin toggles are preserved

#### Scenario: Legacy colorblind-safe identifier is accepted
- **WHEN** a stored color theme uses the legacy `colorblind-safe` identifier
- **THEN** it resolves to `Automatic` and subsequent saves write the `automatic` identifier

#### Scenario: Legacy IDLE Classic identifier migrates to IDLE New
- **WHEN** a version-1 or stored color-theme value uses the legacy `idle-classic` identifier
- **THEN** it resolves to `IDLE New` and subsequent saves write the `idle-new` identifier

#### Scenario: Malformed appearance or theme falls back safely
- **WHEN** the preferences file contains an unknown color-theme value or malformed legacy appearance or theme data
- **THEN** preferences fall back to safe defaults without failing startup

### Requirement: Unified color theme selector
Preferences MUST provide one accessible Color Theme choice ordered alphabetically by displayed localized label with `Automatic` (default), `Dracula`, `GitHub Dark`, `GitHub Light`, `Gruvbox Dark`, `Gruvbox Light`, `IDLE Dark`, `IDLE New`, `Monokai`, `One Dark`, `One Light`, `Solarized Dark`, `Solarized Light`, `Zim Dark`, and `Zim Light`, replacing separate appearance and reading-theme controls. Preferences MUST also expose global shell plugin switches.

#### Scenario: Color theme choices are alphabetical
- **WHEN** the user opens Preferences in any locale
- **THEN** the Color Theme dropdown lists the themes in ascending alphabetical order of their displayed labels

#### Scenario: Single color theme control
- **WHEN** the user opens Preferences
- **THEN** the dialog exposes the Appearance color-theme choice and global shell plugin switches without a separate application style selector, Markdown capability groups, or notebook-scoped plugin overrides

#### Scenario: Selected theme value remains readable
- **WHEN** the user opens Preferences with any color theme selected
- **THEN** the Color Theme control displays the full selected theme name without truncation

#### Scenario: Default selection is Automatic
- **WHEN** the application starts without a saved color theme
- **THEN** Preferences shows `Automatic` selected and the application follows the system light or dark Adwaita style

#### Scenario: Selection persists independently of notebooks
- **WHEN** the user selects a color theme while a notebook is open and later restarts the application
- **THEN** the selection is persisted app-wide, restored on restart, and no file inside the notebook folder is created or modified

### Requirement: Automatic theme follows system appearance
The `Automatic` color theme MUST follow the system light or dark appearance reported by Electron `nativeTheme` (with optional Linux appearance-adapter support where available) and derive its page background, foreground ink, and accent from active runtime system colors while preserving colorblind-safe semantic roles.

#### Scenario: Automatic follows system changes
- **WHEN** the system switches between light and dark style while `Automatic` is active
- **THEN** the application and Read view immediately update to the corresponding system colors and high-contrast flattening still applies

#### Scenario: Automatic respects runtime system colors and accent
- **WHEN** `Automatic` renders Read view under a system theme or accent color different from standard defaults
- **THEN** the page background, body ink, and link accent match the active system colors and semantic colors still meet contrast requirements

#### Scenario: Automatic keeps colorblind-safe roles
- **WHEN** `Automatic` renders headings, syntax-highlighted code, and pending or completed task markers
- **THEN** headings use colorblind-safe blue tints, syntax roles remain distinct and contrast-checked, pending tasks keep red crosses, and completed tasks keep green checks

### Requirement: Color theme polarity controls application style
Each named color theme MUST declare a fixed light or dark polarity that controls the application-wide appearance polarity through Electron `nativeTheme.themeSource` and shared renderer tokens, while application chrome, dialogs, sidebar, and Edit view continue using neutral Adwaita-inspired colors for that polarity.

#### Scenario: Named dark theme switches whole application dark
- **WHEN** the user selects Monokai, Dracula, GitHub Dark, IDLE Dark, Solarized Dark, Gruvbox Dark, One Dark, or Zim Dark while the application is light
- **THEN** the application window, dialogs, sidebar, and Edit view switch immediately to the dark chrome style and the Read view uses the named theme palette

#### Scenario: Named light theme switches whole application light
- **WHEN** the user selects GitHub Light, IDLE New, Solarized Light, Gruvbox Light, One Light, or Zim Light while the application is dark
- **THEN** the application window, dialogs, sidebar, and Edit view switch immediately to the light chrome style and the Read view uses the named theme palette

#### Scenario: Application chrome keeps native Adwaita styling
- **WHEN** any named color theme is active
- **THEN** sidebar, header bar, dialogs, and Edit view keep neutral Adwaita-inspired chrome styling for the active polarity instead of using the named theme's accent or syntax colors

### Requirement: Named color themes style complete Read-view content
Each named color theme MUST define a complete Read-view palette covering page background, body and secondary ink, links, rules, inline-code and code-block surfaces, headings, task markers, syntax roles, and table cell ink and borders, applying the page background to the full rendered Read-view area.

#### Scenario: Named theme colors the whole Read-view page
- **WHEN** the user selects a named color theme with a page open in Read view
- **THEN** the open page re-renders immediately with the theme's page background, body ink, links, rules, inline code, code blocks, headings, tasks, and syntax colors, affecting margins and empty space as well as text runs without changing note files

#### Scenario: Page and code surfaces remain distinct
- **WHEN** a named color theme renders a page containing inline code and fenced code blocks
- **THEN** the page background, inline-code surface, and code-block surface remain visually distinct while all text and tokens meet contrast against their active surface

#### Scenario: Capabilities inherit the themed background
- **WHEN** a page rendered with a named color theme contains LaTeX math or Mermaid diagrams
- **THEN** those capabilities receive the theme's page background and foreground and refresh when the color theme changes

#### Scenario: Tables follow the active theme
- **WHEN** any named color theme or Automatic renders a page containing a pipe table
- **THEN** table cell text, links, code spans, task markers, headers, and borders use the active contrast-checked palette and refresh immediately when the theme or high-contrast mode changes

### Requirement: Color themes preserve contrast and accessibility
Every color theme MUST enforce body-text contrast for semantic colors against its active page or code surface, retain non-color cues, and flatten decorative theme colors and theme backgrounds in high-contrast mode.

#### Scenario: Named themes meet contrast targets
- **WHEN** any named color theme is active in normal contrast mode
- **THEN** body ink, secondary ink, headings, links, task markers, and syntax tokens meet body-text contrast against their active surfaces and rules meet their contrast target

#### Scenario: Non-color cues remain visible
- **WHEN** any color theme renders links, tasks, or highlighted code
- **THEN** links remain underlined, pending and completed tasks keep distinct cross and check shapes, and keywords keep a non-color weight cue

#### Scenario: High contrast overrides named theme decoration
- **WHEN** high-contrast mode is enabled while any named color theme is active
- **THEN** the named theme's decorative colors and page background are ignored and Read-view text, surfaces, headings, syntax, and tasks flatten to the active high-contrast foreground and background while structural cues remain visible

### Requirement: Broken link theme colors
Automatic and every named color theme MUST define a contrast-checked broken-link semantic color distinct from the available link color for broken and pending links in Read view. Broken links MUST carry a non-color underline cue that remains distinct in high contrast and chosen themes remain able to distinguish available from broken links.

#### Scenario: Named themes keep broken link contrast
- **WHEN** any named color theme renders available and broken links in Read view
- **THEN** broken links use a contrast-checked color distinct from the available link color and keep a non-color underline cue

#### Scenario: Automatic style uses a distinct broken role
- **WHEN** Automatic renders available and broken links in light or dark style
- **THEN** broken links use a colorblind-safe semantic broken color distinct from available links and keep a non-color cue

#### Scenario: High contrast preserves the broken link cue
- **WHEN** high-contrast mode is enabled with available and broken links in Read view
- **THEN** broken link decoration collapses to the system foreground while the distinct non-color underline cue remains visible
