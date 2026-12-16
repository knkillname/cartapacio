# Design

## Context

Cartapacio already persists app-wide capability and shell-plugin preferences in `preferences.conf`, resolves Read-view typography and semantic colors in `src/theme/`, and applies them through `ReadViewStyle` in `src/app/style.rs`. The Preferences dialog uses generated switch rows and libadwaita widgets. The HIG recommends `AdwStyleManager` with `Follow System`, `Light`, and `Dark`, and recommends keeping custom styling minimal and compatible with light, dark, and high-contrast modes.

## Goals / Non-Goals

**Goals:**

- Offer app-wide appearance choices through `AdwStyleManager`, defaulting to following the system.
- Add named Markdown-only reading themes while keeping the existing colorblind-safe theme as default.
- Preserve contrast, non-color cues, and high-contrast flattening for every theme.
- Persist both preferences safely without changing notebooks or note files.
- Make theme and appearance changes apply live without restarting.

**Non-Goals:**

- Restyling libadwaita widgets, header bar, sidebar, dialogs, or Edit view with community themes.
- Per-notebook theme overrides or changes to `cartapacio.toml`.
- Adding theme management UI beyond the built-in fixed list.
- Adding new dependencies or syntax-language support.

## Decisions

### 1. Persist a typed app preference model without breaking legacy files

Introduce `Appearance`, `ReadingTheme`, and `AppPreferences` in the UI-independent theme/storage layer. Keep existing `load_preferences`/`save_preferences` APIs for capability/plugin compatibility while adding `load_app_preferences`/`save_app_preferences` and `PreferencesStore::load_app`/`save_app`. The same version-1 `key=value` format gains `appearance` and `reading-theme` keys; missing keys resolve to defaults and malformed values fall back to defaults.

### 2. Apply appearance exclusively through AdwStyleManager

Map `FollowSystem -> ColorScheme::Default`, `Light -> ForceLight`, and `Dark -> ForceDark`. Apply the saved preference before presenting the main window and immediately when Preferences changes. The sidebar, header bar, dialogs, and Edit view remain standard libadwaita and follow the active style.

### 3. Derive named reading themes through Semantic ReadPalette fields

Add `ReadingTheme` with `ColorblindSafe`, `Monokai`, `Dracula`, `GitHubLight`, `GitHubDark`, and `IdleClassic`. The IDLE Classic theme uses Python IDLE's classic light anchors—orange keywords, purple built-ins and types, blue definitions and headings, green strings and completed tasks, red comments and pending tasks—on a softened light code-block surface so blocks remain visible against light pages. Extend `ReadPalette` with a separate code-block surface/ink and a `derive_with_theme` path. Page background, body ink, rules, links, and inline-code surface remain derived from the active system theme; reading themes override headings, task anchors, code-block surface/ink, and syntax tokens, with every color passed through `ensure_contrast`. High contrast ignores the selected theme entirely and sets every decorative role to system foreground/background.

### 4. Reuse existing Preferences dialog controls

Add accessible `AdwComboRow` controls in a General Preferences page: Style (Follow System, Light, Dark) and Color Theme (six built-in themes). Selection callbacks persist through `save_app`, apply live, and rerender the active Read view. Existing generated capability/plugin switch rows stay unchanged.

### 5. Architecture and SOLID/DRY/KISS view

```mermaid
classDiagram
    class AppPreferences {
        +requested()
        +appearance()
        +readingTheme()
    }
    class PreferencesStore {
        +loadApp()
        +saveApp()
    }
    class ReadingThemeSpec {
        +namedSpec(theme)
    }
    class ReadPalette {
        +derive(fg, bg, accent, highContrast)
        +deriveWithTheme(fg, bg, accent, highContrast, theme)
    }
    class ReadViewStyle {
        +resolve(view, theme)
        +configureTag(tag, previewTag)
    }
    class PreferencesDialog {
        +buildAppearanceGroup()
        +buildReadingGroup()
    }

    PreferencesStore *-- AppPreferences : persists
    AppPreferences --> ReadingThemeSpec : selects
    ReadPalette --> ReadingThemeSpec : reads anchors
    ReadViewStyle --> ReadPalette : reads palette
    PreferencesDialog --> PreferencesStore : saves
    PreferencesDialog --> ReadViewStyle : triggers rerender
```

- **Single responsibility:** file persistence, typed preference state, pure theme derivation, and GTK styling remain separate.
- **Open/closed and dependency inversion:** named theme data lives behind `ReadingThemeSpec`; adding a theme only extends enum/spec mapping and palette tests without changing GTK code.
- **DRY:** all theme colors are derived and contrast-checked once in `ReadPalette`, reused by GTK tags and tests.
- **KISS:** reuse the existing Preferences dialog, `AdwStyleManager`, and preview tag pipeline; no new dependency or notebook file format change.

## Risks / Trade-offs

- Named dark code surfaces inside a light Adwaita page need separate code-block ink to stay readable → palette tracks `code_block_surface` and `code_block_ink` independently from page ink/inline-code surface.
- Community palettes may have low contrast in canonical form → every token and heading/task anchor passes through contrast enforcement, so displayed shades may be slightly adjusted while preserving theme identity.
- Existing preference files must keep working → reserved keys are optional and missing keys resolve to defaults; tests cover legacy and malformed files.
- Combo rows must remain keyboard accessible → use libadwaita `AdwComboRow` with accessible labels and verify via manual UI checklist.

## Migration Plan

No data migration is required. Existing `preferences.conf` files without the new keys load with defaults. Rollback is a normal revert because note files and notebook configuration are untouched.
