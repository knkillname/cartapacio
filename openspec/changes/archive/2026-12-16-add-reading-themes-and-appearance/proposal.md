# Proposal

## Why

Users have asked for familiar developer color themes in the Markdown Read view and for an explicit way to choose the light or dark Adwaita appearance. The GNOME Human Interface Guidelines recommend following the system style by default and allow a per-app appearance preference with three options (follow system, light, dark), while keeping custom styling focused on content and compatible with high-contrast and accessibility requirements.

## What Changes

- Add an app-wide Adwaita appearance preference (`Follow System`, `Light`, `Dark`) in the Preferences dialog, applied through `AdwStyleManager` and persisted outside notebooks.
- Add a Markdown reading color-theme preference in Preferences with `Colorblind-safe` (default), `Monokai`, `Dracula`, `GitHub Light`, `GitHub Dark`, and `IDLE Classic`.
- Scope reading themes to rendered Markdown only (headings, task markers, code-block surfaces, and syntax tokens); application chrome remains standard Adwaita.
- Keep every named theme contrast-checked against the active page or code surface; high-contrast mode ignores reading themes and flattens colors to the system foreground/background.
- Persist appearance and reading-theme choices in the versioned `preferences.conf` file with safe defaults and fallback for legacy or malformed files.
- Update Preferences documentation, reading documentation, manual UI verification guidance, and specification deltas.

## Capabilities

### New Capabilities

- `reading-themes`: App-wide appearance and Markdown-only reading color themes, including persistence, contrast, and high-contrast behavior.

### Modified Capabilities

- `note-editor`: Read-view semantic colors now honor the selected Markdown reading theme while preserving contrast, non-color cues, and high-contrast flattening.

## Impact

Affected code includes UI-independent palette/theme tokens (`src/theme/`), preference persistence (`src/storage/preferences.rs`), shell preference loading and dialogs (`src/app/`), and the Read-view GTK style adapter. Note formats, notebook files, feature registries, and dependencies remain unchanged.

```mermaid
classDiagram
    class AppPreferences {
        +requested
        +appearance
        +readingTheme
    }
    class Appearance {
        <<enumeration>>
        FollowSystem
        Light
        Dark
    }
    class ReadingTheme {
        <<enumeration>>
        ColorblindSafe
        Monokai
        Dracula
        GitHubLight
        GitHubDark
        IdleClassic
    }
    class ReadPalette {
        +deriveWithTheme(fg, bg, accent, highContrast, theme)
    }
    class PreferencesDialog {
        +showPreferences()
        +setAppearance()
        +setReadingTheme()
    }
    class StyleManager {
        +setColorScheme(scheme)
    }
    class GtkReadView {
        +renderReadView()
    }

    AppPreferences *-- Appearance
    AppPreferences *-- ReadingTheme
    PreferencesDialog --> AppPreferences : persists
    PreferencesDialog --> StyleManager : applies appearance
    PreferencesDialog --> GtkReadView : rerenders theme
    GtkReadView --> ReadPalette : resolves themed colors
```

The design keeps a single preference model and palette source (DRY), separates pure semantic tokens from GTK application (SOLID single responsibility), and extends the existing preference dialog and Read-view tag pipeline without introducing new dependencies or notebook-format changes (KISS).
