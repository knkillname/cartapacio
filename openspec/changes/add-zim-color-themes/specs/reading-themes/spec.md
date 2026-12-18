# Spec Delta

## MODIFIED Requirements

### Requirement: Unified color theme selector
Preferences MUST provide one accessible Color Theme choice ordered alphabetically by displayed localized label with `Automatic` (default), `Dracula`, `GitHub Dark`, `GitHub Light`, `Gruvbox Dark`, `Gruvbox Light`, `IDLE Dark`, `IDLE New`, `Monokai`, `One Dark`, `One Light`, `Solarized Dark`, `Solarized Light`, `Zim Dark`, and `Zim Light`, replacing separate appearance and reading-theme controls.

#### Scenario: Color theme choices are alphabetical
- **WHEN** the user opens Preferences in any locale
- **THEN** the Color Theme dropdown lists the themes in ascending alphabetical order of their displayed labels

#### Scenario: Single color theme control
- **WHEN** the user opens Preferences
- **THEN** the dialog exposes only the Appearance color-theme choice and no separate application style selector or Markdown capability and plugin groups

#### Scenario: Selected theme value remains readable
- **WHEN** the user opens Preferences with any color theme selected
- **THEN** the Color Theme control displays the full selected theme name without truncation

#### Scenario: Default selection is Automatic
- **WHEN** the application starts without a saved color theme
- **THEN** Preferences shows `Automatic` selected and the application follows the system light or dark Adwaita style

#### Scenario: Selection persists independently of notebooks
- **WHEN** the user selects a color theme while a notebook is open and later restarts the application
- **THEN** the selection is persisted app-wide, restored on restart, and no file inside the notebook folder is created or modified

### Requirement: Color theme polarity controls application style
Each named color theme MUST declare a fixed light or dark polarity that controls the application-wide Adwaita style, while application chrome, dialogs, sidebar, and Edit view continue using native Adwaita colors for that polarity.

#### Scenario: Named dark theme switches whole application dark
- **WHEN** the user selects Monokai, Dracula, GitHub Dark, IDLE Dark, Solarized Dark, Gruvbox Dark, One Dark, or Zim Dark while the application is light
- **THEN** the application window, dialogs, sidebar, and Edit view switch immediately to the dark Adwaita style and the Read view uses the named theme palette

#### Scenario: Named light theme switches whole application light
- **WHEN** the user selects GitHub Light, IDLE New, Solarized Light, Gruvbox Light, One Light, or Zim Light while the application is dark
- **THEN** the application window, dialogs, sidebar, and Edit view switch immediately to the light Adwaita style and the Read view uses the named theme palette

#### Scenario: Application chrome keeps native Adwaita styling
- **WHEN** any named color theme is active
- **THEN** sidebar, header bar, dialogs, and Edit view keep standard Adwaita styling for the active polarity instead of using the named theme's accent or syntax colors
