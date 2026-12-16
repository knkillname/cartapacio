//! UI-independent Read-view typography and palette tokens.
//!
//! This module owns the semantic typographic scale, spacing rhythm, and color
//! role derivation used by the GTK Read-view adapter and by capabilities that
//! share its visual language (LaTeX math and Mermaid diagrams). It contains no
//! GTK types so the rules and contrast fallbacks can be unit tested headlessly.
//!
//! ```
//! use cartapacio::typography::{ReadPalette, ReadTypography, Rgb};
//!
//! let typography = ReadTypography::new(16.0);
//! assert_eq!(typography.heading_style(1).scale, 1.75);
//! assert_eq!(typography.heading_style(4).scale, 1.0);
//!
//! let palette = ReadPalette::derive(
//!     Rgb::new(0x22, 0x22, 0x22),
//!     Rgb::new(0xff, 0xff, 0xff),
//!     Rgb::new(0x1c, 0x71, 0xd8),
//!     false,
//! );
//! assert!(palette.link.contrast_ratio(palette.background) >= 4.5);
//! ```

/// Minimum contrast ratio for body-size text.
pub const BODY_TEXT_MIN_CONTRAST: f64 = 4.5;
/// Minimum contrast ratio for large text and structural rules.
pub const LARGE_TEXT_MIN_CONTRAST: f64 = 3.0;

/// Relative scale for body text.
pub const BODY_SCALE: f64 = 1.0;
/// Relative scale for level-one headings.
pub const H1_SCALE: f64 = 1.75;
/// Relative scale for level-two headings.
pub const H2_SCALE: f64 = 1.4;
/// Relative scale for level-three headings.
pub const H3_SCALE: f64 = 1.2;
/// Relative scale for level-four through level-six headings.
pub const DEEP_HEADING_SCALE: f64 = 1.0;
/// Relative scale for inline code spans.
pub const CODE_SPAN_SCALE: f64 = 0.9;
/// Relative scale for block code.
pub const CODE_BLOCK_SCALE: f64 = 0.88;
/// Line-height factor applied to Read-view body text.
pub const BODY_LINE_HEIGHT: f64 = 1.5;

/// Targeted maximum reading-column width in logical pixels.
pub const READ_MEASURE_WIDTH: i32 = 600;
/// Horizontal page margin inside the Read view in logical pixels.
pub const READ_HORIZONTAL_MARGIN: i32 = 28;
/// Vertical page margin inside the Read view in logical pixels.
pub const READ_VERTICAL_MARGIN: i32 = 36;

/// Default body font size in logical pixels when no system size is available.
pub const DEFAULT_BODY_FONT_SIZE: f64 = 16.0;
/// Relative scale for inline math formulas.
pub const MATH_INLINE_SCALE: f64 = 1.0;
/// Relative scale for display math formulas.
pub const MATH_DISPLAY_SCALE: f64 = 1.15;

/// A semantic color stored as opaque 8-bit sRGB channels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Rgb {
    /// Red channel from `0` to `255`.
    pub red: u8,
    /// Green channel from `0` to `255`.
    pub green: u8,
    /// Blue channel from `0` to `255`.
    pub blue: u8,
}

impl Rgb {
    /// Opaque black.
    pub const BLACK: Self = Self::new(0, 0, 0);
    /// Opaque white.
    pub const WHITE: Self = Self::new(255, 255, 255);

    /// Creates a color from explicit sRGB channels.
    #[must_use]
    pub const fn new(red: u8, green: u8, blue: u8) -> Self {
        Self { red, green, blue }
    }

    /// Parses an opaque `#rrggbb` color, returning `None` for invalid input.
    #[must_use]
    pub fn from_hex(hex: &str) -> Option<Self> {
        let hex = hex.trim().strip_prefix('#').unwrap_or_else(|| hex.trim());
        if hex.len() != 6 {
            return None;
        }
        let red = u8::from_str_radix(&hex[0..2], 16).ok()?;
        let green = u8::from_str_radix(&hex[2..4], 16).ok()?;
        let blue = u8::from_str_radix(&hex[4..6], 16).ok()?;
        Some(Self::new(red, green, blue))
    }

    /// Formats the color as lowercase `#rrggbb`.
    #[must_use]
    pub fn to_hex(self) -> String {
        format!("#{:02x}{:02x}{:02x}", self.red, self.green, self.blue)
    }

    /// Returns the WCAG relative luminance of the color.
    #[must_use]
    pub fn relative_luminance(self) -> f64 {
        0.2126f64.mul_add(
            linear_channel(self.red),
            0.7152f64.mul_add(
                linear_channel(self.green),
                0.0722 * linear_channel(self.blue),
            ),
        )
    }

    /// Returns the WCAG contrast ratio between two colors.
    #[must_use]
    pub fn contrast_ratio(self, other: Self) -> f64 {
        let first = self.relative_luminance();
        let second = other.relative_luminance();
        let (lighter, darker) = if first >= second {
            (first, second)
        } else {
            (second, first)
        };
        (lighter + 0.05) / (darker + 0.05)
    }

    /// Mixes this color toward `target`; `amount` `0.0` keeps `self` and `1.0`
    /// returns `target`.
    #[must_use]
    pub fn blend_toward(self, target: Self, amount: f64) -> Self {
        let amount = if amount.is_finite() {
            amount.clamp(0.0, 1.0)
        } else {
            0.0
        };
        let channel = |start: u8, end: u8| -> u8 {
            rounded_channel(f64::from(end).mul_add(amount, f64::from(start) * (1.0 - amount)))
        };
        Self::new(
            channel(self.red, target.red),
            channel(self.green, target.green),
            channel(self.blue, target.blue),
        )
    }

    /// Returns a color close to `self` that meets `min_ratio` against `background`.
    ///
    /// When `self` already meets the threshold it is returned unchanged. Otherwise
    /// the color is blended toward black or white (whichever contrasts more with
    /// the background) until the threshold is reached.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::typography::Rgb;
    ///
    /// let pale = Rgb::new(0xcc, 0xcc, 0xcc);
    /// let background = Rgb::WHITE;
    /// assert!(pale.contrast_ratio(background) < 3.0);
    /// let readable = pale.ensure_contrast(background, 3.0);
    /// assert!(readable.contrast_ratio(background) >= 3.0);
    /// ```
    #[must_use]
    pub fn ensure_contrast(self, background: Self, min_ratio: f64) -> Self {
        if !min_ratio.is_finite() || self.contrast_ratio(background) >= min_ratio {
            return self;
        }
        let target = if background.relative_luminance() >= 0.5 {
            Self::BLACK
        } else {
            Self::WHITE
        };
        if target.contrast_ratio(background) < min_ratio {
            return target;
        }
        let mut low = 0.0;
        let mut high = 1.0;
        let mut best = target;
        for _ in 0..24 {
            let midpoint = f64::midpoint(low, high);
            let candidate = self.blend_toward(target, midpoint);
            if candidate.contrast_ratio(background) >= min_ratio {
                best = candidate;
                high = midpoint;
            } else {
                low = midpoint;
            }
        }
        best
    }
}

/// Converts one sRGB channel to linear light for luminance computation.
fn linear_channel(channel: u8) -> f64 {
    let value = f64::from(channel) / 255.0;
    if value <= 0.040_45 {
        value / 12.92
    } else {
        ((value + 0.055) / 1.055).powf(2.4)
    }
}

/// Rounds a possibly out-of-range channel value into an 8-bit channel.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
const fn rounded_channel(value: f64) -> u8 {
    value.round().clamp(0.0, 255.0) as u8
}

/// Semantic weight token used by Read-view text roles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextWeight {
    /// Regular body weight (`400`).
    Normal,
    /// Medium weight (`500`) used for non-italic emphasis fallback and deep headings.
    Medium,
    /// Semibold weight (`600`) used for H4 and H5 when available.
    Semibold,
    /// Bold weight (`700`) used for strong emphasis and H1–H3.
    Bold,
}

impl TextWeight {
    /// Returns the numeric OpenType/Pango weight value.
    #[must_use]
    pub const fn numeric(self) -> u16 {
        match self {
            Self::Normal => 400,
            Self::Medium => 500,
            Self::Semibold => 600,
            Self::Bold => 700,
        }
    }
}

/// Semantic color role for a text treatment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InkRole {
    /// Primary body ink.
    Primary,
    /// Secondary ink for deep headings, list markers, and fallback emphasis.
    Secondary,
}

/// Resolved sizing and weight treatment for one heading level.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HeadingStyle {
    /// Scale relative to the system body font size.
    pub scale: f64,
    /// Font weight token.
    pub weight: TextWeight,
    /// Semantic ink role.
    pub ink: InkRole,
}

/// Resolved emphasis treatment depending on true italic availability.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmphasisStyle {
    /// Whether the system family provides a true italic face.
    pub italic: bool,
    /// Weight token used when a true italic face is unavailable.
    pub weight: TextWeight,
    /// Semantic ink role used when a true italic face is unavailable.
    pub ink: InkRole,
}

/// Semantic style role attached to Read-view content.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadRole {
    /// Plain body text.
    Body,
    /// Heading with a level from 1 through 6.
    Heading(u8),
    /// Emphasized text.
    Emphasis,
    /// Strongly emphasized text.
    Strong,
    /// Inline code.
    CodeSpan,
    /// Block-level code.
    CodeBlock,
    /// Block quote nesting depth starting at 1.
    BlockQuote(usize),
    /// List item marker.
    ListMarker,
    /// List nesting depth starting at 0.
    ListDepth(usize),
    /// Link text.
    Link,
    /// Thematic horizontal rule.
    Rule,
}

/// Concrete Read-view typography tokens scaled from a system body font size.
///
/// ```
/// use cartapacio::typography::{ReadTypography, TextWeight};
///
/// let tokens = ReadTypography::new(16.0);
/// assert_eq!(tokens.heading_pixel_size(1), 28.0);
/// assert_eq!(tokens.heading_style(4).weight, TextWeight::Semibold);
/// assert!(tokens.heading_spacing_above(2) > tokens.heading_spacing_below(2));
/// ```
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ReadTypography {
    body_font_size: f64,
}

impl ReadTypography {
    /// Creates tokens from an effective body font size in logical pixels.
    ///
    /// Non-finite or non-positive values fall back to
    /// [`DEFAULT_BODY_FONT_SIZE`].
    #[must_use]
    pub fn new(body_font_size: f64) -> Self {
        let body_font_size = if body_font_size.is_finite() && body_font_size > 0.0 {
            body_font_size
        } else {
            DEFAULT_BODY_FONT_SIZE
        };
        Self { body_font_size }
    }

    /// Returns the effective body font size in logical pixels.
    #[must_use]
    pub const fn body_font_size(self) -> f64 {
        self.body_font_size
    }

    /// Returns the relative heading scale for levels 1 through 6.
    ///
    /// Levels 1–3 use distinct larger steps; levels 4–6 remain at body scale
    /// and are distinguished by weight and ink instead.
    #[must_use]
    pub const fn heading_scale(level: u8) -> f64 {
        match level {
            1 => H1_SCALE,
            2 => H2_SCALE,
            3 => H3_SCALE,
            _ => DEEP_HEADING_SCALE,
        }
    }

    /// Returns the semantic style treatment for a heading level.
    #[must_use]
    pub const fn heading_style(&self, level: u8) -> HeadingStyle {
        let scale = Self::heading_scale(level);
        let (weight, ink) = match level {
            1..=3 => (TextWeight::Bold, InkRole::Primary),
            4 => (TextWeight::Semibold, InkRole::Primary),
            5 => (TextWeight::Semibold, InkRole::Secondary),
            _ => (TextWeight::Medium, InkRole::Secondary),
        };
        HeadingStyle { scale, weight, ink }
    }

    /// Returns the concrete heading size in logical pixels.
    #[must_use]
    pub fn heading_pixel_size(self, level: u8) -> f64 {
        self.body_font_size * Self::heading_scale(level)
    }

    /// Returns the emphasis treatment for the active font capabilities.
    ///
    /// A true italic face is used when available. Otherwise emphasis falls back
    /// to medium weight in secondary ink, which remains distinct from bold
    /// primary-ink strong text and never relies on a synthetic oblique face.
    #[must_use]
    pub const fn emphasis_style(italic_available: bool) -> EmphasisStyle {
        if italic_available {
            EmphasisStyle {
                italic: true,
                weight: TextWeight::Normal,
                ink: InkRole::Primary,
            }
        } else {
            EmphasisStyle {
                italic: false,
                weight: TextWeight::Medium,
                ink: InkRole::Secondary,
            }
        }
    }

    /// Returns the scale factor applied to inline formulas.
    #[must_use]
    pub const fn math_scale(display: bool) -> f64 {
        if display {
            MATH_DISPLAY_SCALE
        } else {
            MATH_INLINE_SCALE
        }
    }

    /// Returns the effective math font size in logical pixels.
    #[must_use]
    pub fn math_font_size(self, display: bool) -> f64 {
        self.body_font_size * Self::math_scale(display)
    }

    /// Returns the inline code size in logical pixels.
    #[must_use]
    pub fn code_span_pixel_size(self) -> f64 {
        self.body_font_size * CODE_SPAN_SCALE
    }

    /// Returns the block code size in logical pixels.
    #[must_use]
    pub fn code_block_pixel_size(self) -> f64 {
        self.body_font_size * CODE_BLOCK_SCALE
    }

    /// Returns the body line-height factor.
    #[must_use]
    pub const fn line_height(self) -> f64 {
        BODY_LINE_HEIGHT
    }

    /// Returns the targeted reading-column width in logical pixels.
    #[must_use]
    pub const fn measure(self) -> i32 {
        READ_MEASURE_WIDTH
    }

    /// Returns the horizontal page margin in logical pixels.
    #[must_use]
    pub const fn horizontal_margin(self) -> i32 {
        READ_HORIZONTAL_MARGIN
    }

    /// Returns the vertical page margin in logical pixels.
    #[must_use]
    pub const fn vertical_margin(self) -> i32 {
        READ_VERTICAL_MARGIN
    }

    /// Converts an em-relative spacing token into rounded logical pixels.
    #[must_use]
    pub fn spacing_em(self, em: f64) -> i32 {
        rounded_spacing(self.body_font_size * em)
    }

    /// Returns space above a heading level in logical pixels.
    #[must_use]
    pub fn heading_spacing_above(self, level: u8) -> i32 {
        let em = match level {
            1 => 1.6,
            2 => 1.35,
            3 => 1.15,
            4 => 1.0,
            5 => 0.9,
            _ => 0.8,
        };
        self.spacing_em(em)
    }

    /// Returns space below a heading level in logical pixels.
    #[must_use]
    pub fn heading_spacing_below(self, level: u8) -> i32 {
        let em = match level {
            1 => 0.6,
            2 => 0.5,
            3 => 0.4,
            4 => 0.35,
            5 => 0.3,
            _ => 0.25,
        };
        self.spacing_em(em)
    }

    /// Returns additional spacing below body paragraphs in logical pixels.
    #[must_use]
    pub fn paragraph_spacing(self) -> i32 {
        self.spacing_em(0.35)
    }

    /// Returns spacing around block-level code and embedded blocks.
    #[must_use]
    pub fn block_spacing(self) -> i32 {
        self.spacing_em(0.6)
    }

    /// Returns spacing around a thematic rule.
    #[must_use]
    pub fn rule_spacing(self) -> i32 {
        self.spacing_em(0.9)
    }

    /// Returns the inset for one block-quote nesting depth.
    #[must_use]
    pub fn quote_indent(self, depth: usize) -> i32 {
        let depth = i32::try_from(depth).unwrap_or(i32::MAX);
        self.spacing_em(1.25).saturating_mul(depth)
    }

    /// Returns the hanging indent of a list item.
    #[must_use]
    pub fn list_hanging_indent(self) -> i32 {
        self.spacing_em(1.25)
    }

    /// Returns the left margin for a list nesting depth.
    #[must_use]
    pub fn list_left_margin(self, depth: usize) -> i32 {
        let depth = i32::try_from(depth).unwrap_or(i32::MAX);
        self.spacing_em(1.5)
            .saturating_mul(depth)
            .saturating_add(self.list_hanging_indent())
    }

    /// Returns the block inset for code and quote blocks.
    #[must_use]
    pub fn block_inset(self) -> i32 {
        self.spacing_em(0.85)
    }

    /// Returns the marker width used by quote rule widgets.
    #[must_use]
    pub fn quote_rule_width(self) -> i32 {
        let scaled = (self.body_font_size * 0.2).round();
        rounded_spacing(scaled).clamp(2, 4)
    }

    /// Returns the thickness of a thematic horizontal rule.
    #[must_use]
    pub const fn rule_thickness(self, high_contrast: bool) -> i32 {
        if high_contrast { 2 } else { 1 }
    }
}

/// Rounds a positive spacing value to logical pixels.
#[allow(clippy::cast_possible_truncation)]
fn rounded_spacing(value: f64) -> i32 {
    if !value.is_finite() || value <= 0.0 {
        return 0;
    }
    value.round().clamp(0.0, f64::from(i32::MAX)) as i32
}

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
    /// use cartapacio::typography::{ReadPalette, Rgb};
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

#[cfg(test)]
mod tests {
    use super::{
        BODY_TEXT_MIN_CONTRAST, InkRole, LARGE_TEXT_MIN_CONTRAST, ReadPalette, ReadTypography, Rgb,
        TextWeight,
    };

    #[test]
    fn heading_size_steps_are_distinct_and_deep_levels_stay_at_body_scale() {
        let tokens = ReadTypography::new(16.0);
        let h1 = tokens.heading_style(1);
        let h2 = tokens.heading_style(2);
        let h3 = tokens.heading_style(3);
        let body = 1.0;
        assert!(h1.scale > h2.scale && h2.scale > h3.scale && h3.scale > body);
        assert_eq!(h1.scale, 1.75);
        assert_eq!(h2.scale, 1.4);
        assert_eq!(h3.scale, 1.2);
        for level in 4..=6 {
            let style = tokens.heading_style(level);
            assert_eq!(style.scale, 1.0);
        }
        assert_eq!(
            (h1.weight, h2.weight, h3.weight),
            (TextWeight::Bold, TextWeight::Bold, TextWeight::Bold)
        );
    }

    #[test]
    fn deep_headings_are_pairwise_distinguishable_by_weight_or_ink() {
        let tokens = ReadTypography::new(16.0);
        let h4 = tokens.heading_style(4);
        let h5 = tokens.heading_style(5);
        let h6 = tokens.heading_style(6);
        assert_eq!(h4.scale, h5.scale);
        assert_eq!(h5.scale, h6.scale);
        assert_ne!((h4.weight, h4.ink), (h5.weight, h5.ink));
        assert_ne!((h5.weight, h5.ink), (h6.weight, h6.ink));
        assert_ne!((h4.weight, h4.ink), (h6.weight, h6.ink));
        assert_eq!(h4.ink, InkRole::Primary);
        assert_eq!(h5.ink, InkRole::Secondary);
        assert_eq!(h6.ink, InkRole::Secondary);
        assert_eq!(h6.weight, TextWeight::Medium);
    }

    #[test]
    fn emphasis_uses_true_italic_or_a_non_bold_fallback_distinct_from_strong() {
        let italic = ReadTypography::emphasis_style(true);
        assert!(italic.italic);
        assert_eq!(italic.weight, TextWeight::Normal);
        assert_eq!(italic.ink, InkRole::Primary);

        let fallback = ReadTypography::emphasis_style(false);
        assert!(!fallback.italic);
        assert_eq!(fallback.weight, TextWeight::Medium);
        assert_eq!(fallback.ink, InkRole::Secondary);
        assert_ne!(fallback.weight, TextWeight::Bold);
        assert_ne!(fallback.weight, TextWeight::Normal);
    }

    #[test]
    fn heading_and_block_spacing_are_monotonic_and_heading_space_is_top_heavy() {
        let tokens = ReadTypography::new(16.0);
        for level in 1..=6 {
            assert!(tokens.heading_spacing_above(level) > tokens.heading_spacing_below(level));
        }
        for level in 1..6 {
            assert!(tokens.heading_spacing_above(level) >= tokens.heading_spacing_above(level + 1));
            assert!(tokens.heading_spacing_below(level) >= tokens.heading_spacing_below(level + 1));
        }
        assert!(tokens.paragraph_spacing() > 0);
        assert!(tokens.block_spacing() >= tokens.paragraph_spacing());
        assert!(tokens.rule_spacing() >= tokens.block_spacing());
        assert!(tokens.quote_indent(2) > tokens.quote_indent(1));
        assert!(tokens.list_left_margin(1) > tokens.list_left_margin(0));
    }

    #[test]
    fn typography_scales_relatively_with_system_body_size() {
        let normal = ReadTypography::new(16.0);
        let large = ReadTypography::new(32.0);
        assert_eq!(
            large.heading_pixel_size(1),
            normal.heading_pixel_size(1) * 2.0
        );
        assert_eq!(large.heading_style(2).scale, normal.heading_style(2).scale);
        assert_eq!(
            large.code_span_pixel_size(),
            normal.code_span_pixel_size() * 2.0
        );
        assert_eq!(
            large.code_block_pixel_size(),
            normal.code_block_pixel_size() * 2.0
        );
        assert!(large.heading_spacing_above(1) > normal.heading_spacing_above(1) * 2 - 2);
        assert!(large.paragraph_spacing() >= normal.paragraph_spacing() * 2 - 1);
        assert_eq!(
            large.math_font_size(false),
            normal.math_font_size(false) * 2.0
        );
        assert!(large.math_font_size(true) > large.math_font_size(false));
        assert_eq!(normal.heading_pixel_size(3), 19.2);
        assert_eq!(normal.code_span_pixel_size(), 14.4);
        assert_eq!(normal.heading_style(5).weight, TextWeight::Semibold);
        assert_eq!(normal.heading_style(6).weight, TextWeight::Medium);
    }

    #[test]
    fn invalid_body_font_size_falls_back_to_default() {
        assert_eq!(
            ReadTypography::new(f64::NAN).body_font_size(),
            super::DEFAULT_BODY_FONT_SIZE
        );
        assert_eq!(
            ReadTypography::new(0.0).body_font_size(),
            super::DEFAULT_BODY_FONT_SIZE
        );
        assert_eq!(
            ReadTypography::new(-4.0).body_font_size(),
            super::DEFAULT_BODY_FONT_SIZE
        );
    }

    #[test]
    fn rgb_hex_roundtrip_and_contrast_math() {
        let color = Rgb::from_hex("#1C71D8").expect("valid hex");
        assert_eq!(color, Rgb::new(0x1c, 0x71, 0xd8));
        assert_eq!(color.to_hex(), "#1c71d8");
        assert!(Rgb::from_hex("1c71d8").is_some());
        assert!(Rgb::from_hex("#fff").is_none());
        assert!(Rgb::from_hex("#gggggg").is_none());
        assert!((Rgb::WHITE.contrast_ratio(Rgb::BLACK) - 21.0).abs() < 0.001);
        assert!(
            (Rgb::new(128, 128, 128).contrast_ratio(Rgb::new(128, 128, 128)) - 1.0).abs() < 1e-9
        );
    }

    #[test]
    fn light_and_dark_palette_derivations_meet_contrast_targets() {
        let light = ReadPalette::derive(
            Rgb::new(0x20, 0x20, 0x20),
            Rgb::WHITE,
            Rgb::new(0x1c, 0x71, 0xd8),
            false,
        );
        assert!(light.ink.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(light.secondary_ink.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(light.link.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(light.rule.contrast_ratio(light.background) >= LARGE_TEXT_MIN_CONTRAST);
        assert_ne!(light.secondary_ink, light.ink);
        assert_ne!(light.code_surface, light.background);

        let dark = ReadPalette::derive(
            Rgb::new(0xf6, 0xf6, 0xf6),
            Rgb::new(0x1d, 0x1d, 0x1d),
            Rgb::new(0x78, 0xae, 0xff),
            false,
        );
        assert!(dark.ink.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(dark.secondary_ink.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(dark.link.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(dark.rule.contrast_ratio(dark.background) >= LARGE_TEXT_MIN_CONTRAST);
        assert_ne!(dark.secondary_ink, dark.ink);
        assert_ne!(dark.code_surface, dark.background);
    }

    #[test]
    fn contrast_fallback_fixes_low_contrast_foreground_and_deepens_roles() {
        let washed_out = Rgb::new(0xf0, 0xf0, 0xf0);
        let background = Rgb::WHITE;
        assert!(washed_out.contrast_ratio(background) < BODY_TEXT_MIN_CONTRAST);
        let fixed = washed_out.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        assert!(fixed.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);

        let palette = ReadPalette::derive(washed_out, background, washed_out, false);
        assert!(palette.ink.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.secondary_ink.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.link.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.rule.contrast_ratio(background) >= LARGE_TEXT_MIN_CONTRAST);
    }

    #[test]
    fn high_contrast_flattens_decorative_roles_but_keeps_non_color_cues() {
        let foreground = Rgb::new(0xff, 0xff, 0xff);
        let background = Rgb::BLACK;
        let palette = ReadPalette::derive(foreground, background, Rgb::new(0x35, 0x84, 0xe4), true);
        assert_eq!(palette.ink, foreground);
        assert_eq!(palette.secondary_ink, foreground);
        assert_eq!(palette.link, foreground);
        assert_eq!(palette.code_surface, background);
        assert_eq!(palette.rule, foreground);
        assert!(palette.decorative_surfaces_flattened());
        assert!(palette.rule_uses_full_foreground());
        assert!(palette.link_uses_underline());
        assert!(palette.code_uses_monospace());
    }
}
