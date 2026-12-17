//! UI-independent color, typography, and Read-view theme tokens shared by the
//! GTK adapter and capabilities.
//!
//! This module owns the semantic typographic scale, spacing rhythm, color
//! arithmetic, color theme metadata and polarity, and palette role derivation
//! used by the GTK adapter and by capabilities that share its visual language
//! (LaTeX math and Mermaid diagrams). It contains no GTK types so theme,
//! contrast, and high-contrast rules can be unit tested headlessly.
//!
//! ```
//! use cartapacio::theme::{ColorTheme, ReadPalette, ReadTypography, Rgb, ThemePolarity};
//!
//! let typography = ReadTypography::new(16.0);
//! assert_eq!(typography.heading_style(1).scale, 1.75);
//! assert_eq!(typography.heading_style(4).scale, 1.0);
//! assert_eq!(ColorTheme::Monokai.polarity(), Some(ThemePolarity::Dark));
//! assert_eq!(ColorTheme::Automatic.polarity(), None);
//!
//! let palette = ReadPalette::derive(
//!     Rgb::new(0x22, 0x22, 0x22),
//!     Rgb::new(0xff, 0xff, 0xff),
//!     Rgb::new(0x1c, 0x71, 0xd8),
//!     false,
//! );
//! assert!(palette.link.contrast_ratio(palette.background) >= 4.5);
//! ```

mod color;
mod palette;
#[cfg(test)]
mod tests;
mod themes;
mod typography;

pub use color::{BODY_TEXT_MIN_CONTRAST, LARGE_TEXT_MIN_CONTRAST, Rgb};
pub use palette::{ReadPalette, SyntaxPalette};
pub use themes::{COLOR_THEMES, ColorTheme, ThemePolarity};
pub use typography::{
    BODY_LINE_HEIGHT, BODY_SCALE, CODE_BLOCK_SCALE, CODE_SPAN_SCALE, DEEP_HEADING_SCALE,
    DEFAULT_BODY_FONT_SIZE, EmphasisStyle, H1_SCALE, H2_SCALE, H3_SCALE, HeadingStyle, InkRole,
    MATH_DISPLAY_SCALE, MATH_INLINE_SCALE, READ_HORIZONTAL_MARGIN, READ_MEASURE_WIDTH,
    READ_VERTICAL_MARGIN, ReadRole, ReadTypography, SyntaxRole, TextWeight,
};
