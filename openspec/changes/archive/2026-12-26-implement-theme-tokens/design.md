# Design

## Context

Theme tokens are pure data imported by both Electron main (for nativeTheme polarity) and the renderer (for CSS variables). High contrast overrides decorative named-theme colors while preserving structural cues.

## Decisions

- Port color math and palette derivation exactly: RGB blending toward contrast target in 24 binary-search steps; automatic uses colorblind-safe Okabe-Ito anchors; named themes use their declared anchor specs and enforce 4.5:1 body and 3:1 rule contrast.
- Keep parse theme ids/aliases deterministic (`colorblind-safe` → `automatic`, `idle-classic` → `idle-new`). `color-theme` storage uses the same ids.
- Generate CSS variables (`--cp-*`) from a resolved palette plus body font size; renderer applies them to the document root; no theme arithmetic in components.
- Keep typography relative scales and spacing helpers pure; high contrast marks `highContrast` so views can add structural cues.

## Diagram

```mermaid
classDiagram
    class Rgb {
      +fromHex()
      +toHex()
      +relativeLuminance()
      +contrastRatio()
      +blendToward()
      +ensureContrast()
    }
    class ColorTheme {
      +id
      +label
      +polarity
      +fromId()
    }
    class ReadPalette {
      +deriveWithTheme()
      +ink(role)
      +highContrast
    }
    class CssTokens {
      +paletteToCssVariables()
      +typographyToCssVariables()
    }
    ReadPalette --> Rgb
    ReadPalette --> ColorTheme
    CssTokens --> ReadPalette
```

All visual derivation is pure and shared; CSS mapping is a single pure function consumed by the renderer (SRP/DRY/KISS).

## Risks

- Named theme anchor fidelity relies on transcription; tests check polarity, contrast targets, and selected canonical colors.
- System accent colors vary by desktop; Automatic takes explicit runtime foreground/background/accent inputs from the host adapter.
