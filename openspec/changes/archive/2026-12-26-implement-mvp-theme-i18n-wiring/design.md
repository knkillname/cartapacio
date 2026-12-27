# Design

## Context

Core theme already exposes 15 palettes, polarity metadata, contrast enforcement, and typography CSS variable generation. Core i18n exposes gettext runtime/plural/formatter. OS-28 wires these into Pinia state, renderer boot, host adapters, and minimal native strings.

## Decisions

- App store owns `colorTheme`/`appearance` and applies theme via `applyThemeToDocument`: named themes derive chrome polarity from fixed theme polarity, Automatic follows system dark and optional foreground/background/accent, high-contrast flattens via core palette, and CSS variables + `data-polarity`/`data-theme`/`data-high-contrast` are set on document root. App mounts consume `appearance:changed` events via `handleAppearanceChanged` and request initial appearance through `initializeAppearance`.
- Core `parsePoCatalog` parses UTF-8 PO sources into runtime `LocaleCatalog` (headers, plurals, contexts, fuzzy skip); renderer imports source PO files with Vite `?raw` as bundled fallback catalogs so no compiled catalogs are committed. `initializeRendererI18n` resolves preferred locales from host or browser, requests one startup `app:get-locale`, overlays host compiled JSON catalog when present, sets document lang, and falls back to English.
- Host adapter `resolveLocaleDirectory` honors `CARTAPACIO_LOCALEDIR` first, then development `target/locale`, packaged resources locale, executable prefix share/locale, and Linux `/usr/share/locale`; `loadHostLocale` orders `LANGUAGE`/`LC_ALL`/`LC_MESSAGES`/`LANG` candidates and safely reads compiled JSON catalogs for both renderer seed and minimal native dialog strings (`Open Notebook`, `New Notebook`, `Open`, `Select`).
- Components call reactive `t()`/`tn()` for strings already present in shipped catalogs; dynamic/remaining strings stay English until OS-39, and POTFILES includes wired TS/Vue sources verified by `scripts/i18n.sh check`.

## Diagram

```mermaid
classDiagram
    class AppStore {
      +colorTheme
      +appearance
      +initializeAppearance()
      +handleAppearanceChanged()
      +setColorTheme()
    }
    class ThemeAdapter {
      +applyThemeToDocument()
    }
    class RendererI18n {
      +initializeRendererI18n()
      +setLocaleCatalog()
      +t()
      +tn()
    }
    class LocaleAdapter {
      +resolveLocaleDirectory()
      +loadCatalogFromDirectory()
      +loadHostLocale()
    }
    class MainIndex
    AppStore --> ThemeAdapter
    RendererI18n --> LocaleAdapter : app:get-locale seed
    MainIndex --> LocaleAdapter : native dialog strings
```

Theme and locale state each have one source of truth; renderer uses core helpers directly while host adapters resolve environment-specific directories and native strings (SRP/DRY/KISS).

## Risks

- Adding `t()` calls requires msgids already present in POT or updating all shipped catalogs; wired strings use existing validated msgids and `i18n check` guards stale/missing extraction.
- Vite raw imports outside renderer root must build: verified by `npm run build`; bundle includes source catalogs by design.
