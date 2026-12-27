# Proposal

## Why

Read view, Edit view, math/Mermaid capabilities, and app chrome all derive colors and typography from a shared, contrast-checked theme model. The Rust implementation defines fifteen themes, WCAG contrast enforcement, high-contrast flattening, and semantic typography tokens that must be ported for visual and accessibility parity.

## What Changes

- Implement sRGB color utilities, WCAG relative luminance/contrast, blending, and contrast enforcement.
- Implement semantic Read palette derivation for Automatic and all named themes, including broken-link roles, task colors, syntax palette contrast, and high-contrast flattening.
- Implement theme metadata (ids, labels, polarity, aliases, canonical order), typography scale/spacing tokens, and CSS custom-property generation for Vue styles.
- Add unit and snapshot-style tests for contrast, polarity, high-contrast, and CSS tokens.

No spec-level behavior changes.
