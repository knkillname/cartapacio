# Proposal

## Why

Cartapacio is inspired by Zim Desktop Wiki, whose default visual language comes from the Tango palette: dark slate body and code ink, green headings, blue links, orange accent tags, and clear green/red task cues. Cartapacio currently offers palettes inspired by developer editors and terminal schemes but has no theme that reflects that Zim heritage.

Adding a paired `Zim Light` and `Zim Dark` theme gives the app a familiar, wiki-like reading identity while reusing the existing contrast-checked palette derivation, polarity switching, persistence, and high-contrast behavior.

## What Changes

- Add `Zim Light` (`zim-light`) and `Zim Dark` (`zim-dark`) color themes, keep the canonical `COLOR_THEMES` registry alphabetically ordered, and sort Preferences theme choices alphabetically by their active localized display label just before presenting the selector.
- Use Tango-derived Zim-inspired anchors for page and code surfaces, body ink, headings, links, task markers, and syntax tokens.
- Extend the internal named-theme specification with an explicit link anchor so Zim's green headings and blue links can coexist; existing themes keep their current link color.
- Add theme metadata, polarity, contrast, persistence, and palette tests for both new themes.
- Add the new theme labels to the gettext template and complete Spanish catalog.
- Update the `reading-themes` specification and user/developer documentation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reading-themes`: Adds `Zim Light` and `Zim Dark` to the unified selector, named-theme polarity lists, and complete Read-view palette behavior.

## Impact

- `src/theme/themes.rs` and `src/theme/palette.rs`: new enum variants, static Tango-inspired specifications, explicit named link color, and palette resolution.
- `src/theme/tests.rs`: coverage for ids, labels, polarity, anchors, contrast, high contrast, and distinct surfaces.
- `po/cartapacio.pot` and `po/es/LC_MESSAGES/cartapacio.po`: localized labels for the new themes.
- `openspec/specs/reading-themes/spec.md` (through this change's delta) and relevant `docs/` pages.

```mermaid
classDiagram
    class ColorTheme {
        <<enumeration>>
        +Automatic
        +OneDark
        +ZimLight
        +ZimDark
        +id() &'static str
        +from_id(&str) Option~ColorTheme~
        +label() String
        +polarity() Option~ThemePolarity~
    }
    class ThemeSpec {
        +ThemeSpec
        +polarity ThemePolarity
        +page_background Rgb
        +page_ink Rgb
        +heading Rgb
        +link Rgb
        +syntax SyntaxPalette
    }
    class ReadPalette {
        +derive_with_theme(...) ReadPalette
        -named(ThemeSpec) ReadPalette
        -ensure_syntax_contrast(...) SyntaxPalette
    }
    class Preferences {
        +COLOR_THEMES
        +Color Theme selector
    }
    Preferences --> ColorTheme : lists
    ColorTheme --> ThemeSpec : selects declarative data
    ThemeSpec --> ReadPalette : shared contrast derivation
```

The design keeps each palette as declarative data (KISS), reuses one contrast-enforcing derivation path for every theme (DRY), and leaves each theme responsible only for supplying its design anchors (SOLID).
