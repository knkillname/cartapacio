# Spec Delta

## MODIFIED Requirements

### Requirement: Automatic theme follows system Adwaita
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
