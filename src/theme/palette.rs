//! Semantic Read-view palette derivation and high-contrast policy.

use super::color::{BODY_TEXT_MIN_CONTRAST, LARGE_TEXT_MIN_CONTRAST, Rgb};

/// Resolved Read-view semantic color palette.
///
/// The palette derives restrained roles from the active system foreground,
/// background, and accent colors while enforcing contrast thresholds. In
/// high-contrast mode decorative surfaces collapse to the system foreground and
/// background, so structure must remain legible through weight, underlines,
/// borders, and monospace styling.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadPalette {
    /// Primary text ink.
    pub ink: Rgb,
    /// Secondary text ink used for deep headings, list markers, and fallback emphasis.
    pub secondary_ink: Rgb,
    /// Link accent color.
    pub link: Rgb,
    /// Subtle surface used behind code and diagram fills.
    pub code_surface: Rgb,
    /// Border and horizontal rule color.
    pub rule: Rgb,
    /// Active page background.
    pub background: Rgb,
    /// Whether high-contrast decoration flattening is active.
    pub high_contrast: bool,
}

impl ReadPalette {
    /// Derives a semantic palette from explicit theme colors.
    ///
    /// ```
    /// use cartapacio::theme::{ReadPalette, Rgb};
    ///
    /// let palette = ReadPalette::derive(
    ///     Rgb::new(0xf6, 0xf6, 0xf6),
    ///     Rgb::new(0x1d, 0x1d, 0x1d),
    ///     Rgb::new(0x78, 0xae, 0xff),
    ///     false,
    /// );
    /// assert!(palette.ink.contrast_ratio(palette.background) >= 4.5);
    /// assert!(palette.rule.contrast_ratio(palette.background) >= 3.0);
    /// assert!(!palette.high_contrast);
    /// ```
    #[must_use]
    pub fn derive(foreground: Rgb, background: Rgb, accent: Rgb, high_contrast: bool) -> Self {
        let ink = foreground.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        if high_contrast {
            return Self {
                ink,
                secondary_ink: ink,
                link: ink,
                code_surface: background,
                rule: ink,
                background,
                high_contrast: true,
            };
        }
        let secondary_ink = ink
            .blend_toward(background, 0.32)
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let link_accent = accent.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let code_surface = background.blend_toward(ink, 0.06);
        let rule = background
            .blend_toward(ink, 0.28)
            .ensure_contrast(background, LARGE_TEXT_MIN_CONTRAST);
        Self {
            ink,
            secondary_ink,
            link: link_accent,
            code_surface,
            rule,
            background,
            high_contrast: false,
        }
    }

    /// Links always keep an underline cue in addition to accent color.
    #[must_use]
    pub const fn link_uses_underline(self) -> bool {
        true
    }

    /// Code always keeps a monospace cue in addition to its surface.
    #[must_use]
    pub const fn code_uses_monospace(self) -> bool {
        true
    }

    /// High-contrast rules use the full foreground color instead of a subtle tint.
    #[must_use]
    pub const fn rule_uses_full_foreground(self) -> bool {
        self.high_contrast
    }

    /// Reports whether decorative tints are flattened to foreground/background.
    #[must_use]
    pub const fn decorative_surfaces_flattened(self) -> bool {
        self.high_contrast
    }
}
