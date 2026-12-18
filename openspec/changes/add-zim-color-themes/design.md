# Design

## Context

See `proposal.md` for motivation and `specs/reading-themes/spec.md` for the observable contract. Named themes are declarative `ThemeSpec` values in `src/theme/themes.rs`; `ReadPalette::named` in `src/theme/palette.rs` converts them into semantic roles and enforces contrast against page and code surfaces. Preferences, persistence, high-contrast flattening, and GTK styling are already theme-agnostic and do not need new branches.

Zim Desktop Wiki's `data/style.conf` derives its default look from the Tango palette: body/code ink `#2e3436`, dark code ink `#d3d7cf`, headings `#4e9a06`, lights links blue with dark `#729fcf`, code `#2e3436`/`#d3d7cf`, orange tags `#ce5c00`/`#fcaf3e`, and yellow/red task accents. Cartapacio maps those cues into Read-view roles while preserving its accessibility contrast thresholds.

## Goals / Non-Goals

**Goals:**
- Add a coherent light/dark Zim-inspired pair with stable ids and localized labels.
- Preserve Zim's visual identity: green headings, blue links, Tango orange/green/red accents, and slate/cream neutrals.
- Reuse the existing contrast, polarity, persistence, and high-contrast machinery.
- Keep all theme metadata declarative and test-covered.

**Non-Goals:**
- No new preference format or migration.
- No per-theme code paths in GTK or capabilities.
- No translation of documentation pages into Spanish; repository content stays English except localized product strings.
- No exact pixel-for-pixel clone of Zim's GTK chrome; Cartapacio keeps native Adwaita application chrome for the selected polarity.

## Decisions

### 1. Add a paired `Zim Light` and `Zim Dark` theme

Add `ColorTheme::ZimLight` (`"zim-light"`, label `Zim Light`, light polarity) and `ColorTheme::ZimDark` (`"zim-dark"`, label `Zim Dark`, dark polarity) to `COLOR_THEMES`, keeping the canonical registry alphabetically ordered, and sort the Preferences options by `ColorTheme::label()` at runtime so localized names such as `Zim claro`/`Zim oscuro` remain alphabetical in every locale. Persistence stores stable ids through `ColorTheme::from_id`, so selector order does not affect saved preferences or require a version bump.

### 2. Make named link color explicit

Zim uses green headings and blue links, while `ThemeSpec` currently has no link field and `ReadPalette::named` sets `link` to the heading color. Add a `link: Rgb` field to `ThemeSpec` and resolve it with `ensure_contrast` against the page background before deriving broken links. Populate all existing themes with `link` equal to their current `heading` anchor so their behavior stays unchanged; give Zim Light `#3465a4` and Zim Dark `#729fcf`.

### 3. Zim-inspired Tango anchors

| Theme | Polarity | Page | Ink | Heading | Link | Inline code | Code block | Block ink |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Zim Light | Light | `#ffffff` | `#2e3436` | `#4e9a06` | `#3465a4` | `#f1f1ef` | `#e5e5e2` | `#2e3436` |
| Zim Dark | Dark | `#2e3436` | `#eeeeec` | `#73d216` | `#729fcf` | `#3d4244` | `#23282a` | `#d3d7cf` |

Task and syntax anchors:

| Theme | Checked | Unchecked | Keyword | Type | Function | String | Number | Comment |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Zim Light | `#4e9a06` | `#cc0000` | `#a40000` | `#75507b` | `#ce5c00` | `#4e9a06` | `#3465a4` | `#555753` |
| Zim Dark | `#73d216` | `#ef2929` | `#ef2929` | `#ad7fa8` | `#fcaf3e` | `#8ae234` | `#729fcf` | `#babdb6` |

`ReadPalette::named` will apply the existing `ensure_contrast` adjustment to headings, links, task markers, code ink, and syntax tokens, so the resolved palette may be slightly darkened or lightened relative to the anchors while always meeting body-text contrast. High contrast continues to ignore named colors and flatten to the active system foreground and background.

### 4. Validation and documentation

Theme tests will extend `EXPECTED_NAMED_THEMES`, update theme counts, and assert the Zim ids, labels, polarity, anchors, distinct link/heading colors, distinct syntax roles, and contrast on every surface. The Spanish catalog and template will include `Zim Light`/`Zim Dark`, and the reading-themes spec plus preferences/reading/manual-verification docs will enumerate the new choices.

### Architecture

```mermaid
classDiagram
    class ThemeRegistry {
        +COLOR_THEMES [ColorTheme; 15]
    }
    class ThemeSpec {
        +polarity ThemePolarity
        +page_background Rgb
        +page_ink Rgb
        +heading Rgb
        +link Rgb
        +syntax SyntaxPalette
    }
    class ZimLightSpec {
        +polarity Light
        +Tango light anchors
    }
    class ZimDarkSpec {
        +polarity Dark
        +Tango dark anchors
    }
    class PaletteDeriver {
        +derive_with_theme(...) ReadPalette
        -ensure_contrast(...)
    }
    class PreferencesPersistence {
        +id zim-light / zim-dark
    }
    ThemeRegistry --> ThemeSpec : owns
    ThemeSpec <|-- ZimLightSpec
    ThemeSpec <|-- ZimDarkSpec
    ThemeSpec --> PaletteDeriver : derives semantic palette
    PreferencesPersistence --> ThemeRegistry : restores selection
```

### Risks and mitigations

- **Contrast enforcement changes anchors:** green headings and orange/red syntax tokens may be adjusted. Tests verify final contrast and distinctness on active surfaces.
- **Unique surface requirement:** named themes must have unique inline and code-block surfaces; the Zim values are distinct from all existing themes and from each other.
- **Localization completeness:** the Spanish catalog test fails if `Zim Light`/`Zim Dark` are left untranslated; extraction and catalog checks run after the code change.
- **Spec coherence:** `reading-themes` enumerates themes and polarity lists; the change delta updates both requirements and preserves existing scenario names.
