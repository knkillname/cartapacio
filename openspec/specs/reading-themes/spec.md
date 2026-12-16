# reading-themes Specification

## Purpose
Provide app-wide libadwaita appearance choices and Markdown-only reading color themes that remain accessible, contrast-checked, and persisted outside notebooks.

## Requirements

### Requirement: App-wide appearance preference
The Preferences dialog MUST provide an accessible Appearance preference with `Follow System` (default), `Light`, and `Dark` options that apply to the application through `AdwStyleManager` and persist app-wide outside notebook folders.

#### Scenario: Default follows system style
- **WHEN** the application starts without a saved appearance preference
- **THEN** the appearance is `Follow System`, so libadwaita follows the system light or dark style setting

#### Scenario: User forces light or dark style
- **WHEN** the user selects `Light` or `Dark` in Preferences
- **THEN** the application window and dialogs immediately switch to the corresponding Adwaita color scheme, the selected option is persisted, and the choice survives restart

#### Scenario: Appearance is independent of notebooks
- **WHEN** the user changes appearance while a notebook is open
- **THEN** no file inside the notebook folder is created or modified and the same appearance applies to every notebook

### Requirement: Markdown reading color themes
Preferences MUST provide a Markdown reading color-theme choice with `Colorblind-safe` (default), `Monokai`, `Dracula`, `GitHub Light`, `GitHub Dark`, and `IDLE Classic`, and the selected theme MUST affect only rendered Markdown content—headings, task markers, code-block surfaces, and syntax token colors—while application chrome remains standard libadwaita styling.

#### Scenario: Default theme keeps colorblind-safe palette
- **WHEN** the application starts without a saved reading theme
- **THEN** Read view uses the built-in colorblind-safe palette derived from the active system theme

#### Scenario: Named themes recolor Markdown only
- **WHEN** the user selects Monokai, Dracula, GitHub Light, GitHub Dark, or IDLE Classic in Preferences while a page is open in Read view
- **THEN** the open Read view re-renders immediately with the theme's Markdown heading, task, code-block surface, and syntax colors while sidebar, header bar, dialogs, and Edit view remain unchanged, and note files remain byte-for-byte unchanged

#### Scenario: Named themes meet contrast and high-contrast rules
- **WHEN** a named reading theme is active in light or dark app appearance
- **THEN** its Markdown semantic colors meet body-text contrast against their active surfaces, task markers retain distinct shapes, syntax keywords retain a non-color weight cue, and high-contrast mode ignores the named theme and flattens all decorative colors to the system foreground and background

#### Scenario: Theme choice persists independently from notes
- **WHEN** the user selects a reading theme and later restarts the application
- **THEN** the selected theme is restored from app-wide preferences and no notebook files were modified

### Requirement: Persisted app preferences remain backward compatible
The versioned `preferences.conf` store MUST persist appearance and reading-theme keys alongside capability and plugin toggles, resolve missing keys or legacy files to defaults, reject malformed values safely, and ignore unknown identifiers without failing startup.

#### Scenario: Legacy preferences still load
- **WHEN** an existing version-1 preferences file contains only capability or plugin toggles
- **THEN** those toggles load as before and appearance and reading theme default to `Follow System` and `Colorblind-safe`

#### Scenario: Malformed appearance or theme falls back safely
- **WHEN** the preferences file contains an unknown appearance or reading-theme value
- **THEN** preferences fall back to defaults without failing startup
