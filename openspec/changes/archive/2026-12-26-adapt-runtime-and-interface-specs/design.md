# Design

## Context

Cartapacio must run on Ubuntu Linux as the release reference, on macOS as a secondary Electron target, and later expose degraded browser/Android adapters through ports. The UI stays GNOME HIG / Adwaita-inspired but is rendered by Vue with CSS tokens, not GTK.

## Decisions

- Electron `BrowserWindow` uses native frame, `contextIsolation`, `sandbox`, no `nodeIntegration`, a narrow typed preload bridge, CSP, navigation/window-open denial, and fuses.
- Shared core theme tokens and i18n catalogs are imported directly by the renderer; only minimal strings for native dialogs/menus enter main. No per-label IPC round-trips.
- Electron `nativeTheme` is the cross-platform appearance baseline. An optional Linux-only appearance adapter may use `gsettings`; macOS and Android never spawn that subprocess.
- Access keys are allocated by a Vue mnemonic utility per surface with accessible names stripped of markers.
- TOC layout uses CSS container/media queries at 900 px and 720 px instead of libadwaita split views.

## Diagram

```mermaid
classDiagram
    class ShellWindow {
      +headerBar()
      +sidebar()
      +contentArea()
      +secureWebPreferences()
    }
    class ThemeProvider {
      <<interface>>
      +get()
      +subscribe()
    }
    class ElectronAppearance {
      +nativeTheme()
      +linuxGsettingsOptional()
    }
    class RendererTheme {
      +computeCssTokens()
    }
    class I18nRuntime {
      +t()
      +tn()
      +format()
    }
    class MainNativeStrings {
      +dialogLabels()
    }
    ThemeProvider <|.. ElectronAppearance
    ElectronAppearance --> RendererTheme : appearance event
    RendererTheme --> ShellWindow : CSS variables
    I18nRuntime --> ShellWindow
    I18nRuntime --> MainNativeStrings
```

The port keeps the OS appearance source and UI token consumer decoupled, while i18n lives in one shared module with minimal duplication for native strings (SOLID/DRY/KISS).

## Risks

- macOS appearance differences: nativeTheme and system colors are the baseline; manual verification records limits.
- Cross-platform font scale: Linux gsettings is optional; large-text CSS remains relative and testable.
