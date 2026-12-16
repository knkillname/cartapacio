//! UI-independent Read-view theme tokens shared by the GTK adapter and capabilities.
//!
//! This module owns the semantic typographic scale, spacing rhythm, color
//! arithmetic, and palette role derivation used by the GTK Read-view adapter
//! and by capabilities that share its visual language (LaTeX math and Mermaid
//! diagrams). It contains no GTK types so the rules and contrast fallbacks can
//! be unit tested headlessly.
//!
//! ```
//! use cartapacio::theme::{ReadPalette, ReadTypography, Rgb};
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

mod color;
mod palette;
#[cfg(test)]
mod tests;
mod themes;
mod typography;

pub use color::{BODY_TEXT_MIN_CONTRAST, LARGE_TEXT_MIN_CONTRAST, Rgb};
pub use palette::{ReadPalette, SyntaxPalette};
pub use themes::{READING_THEMES, ReadingTheme};
pub use typography::{
    BODY_LINE_HEIGHT, BODY_SCALE, CODE_BLOCK_SCALE, CODE_SPAN_SCALE, DEEP_HEADING_SCALE,
    DEFAULT_BODY_FONT_SIZE, EmphasisStyle, H1_SCALE, H2_SCALE, H3_SCALE, HeadingStyle, InkRole,
    MATH_DISPLAY_SCALE, MATH_INLINE_SCALE, READ_HORIZONTAL_MARGIN, READ_MEASURE_WIDTH,
    READ_VERTICAL_MARGIN, ReadRole, ReadTypography, SyntaxRole, TextWeight,
};
