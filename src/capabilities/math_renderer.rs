//! Isolated pure-Rust LaTeX typesetting adapter built on `RaTeX`.
//!
//! All crate-specific `RaTeX` calls live here so the parser, preview model, and
//! GTK code work only with [`MathRenderer`], [`MathSvg`], and [`MathError`].
//! No external `TeX` process, browser, network access, or temporary file is
//! involved.

use ratex_layout::{LayoutOptions, layout, to_display_list, validate_layout};
use ratex_parser::parse;
use ratex_svg::{SvgColorSyntax, SvgOptions, render_to_svg_with_color_syntax};
use ratex_types::color::Color;
use ratex_types::math_style::MathStyle;

/// Maximum TeX source length accepted for one formula.
pub const MAX_TEX_LENGTH: usize = 2000;

/// Base font size in SVG logical pixels.
const BASE_FONT_SIZE: f64 = 24.0;
/// Padding around the rendered formula in logical pixels.
const SVG_PADDING: f64 = 4.0;
/// Stroke width for path-based math symbols in logical pixels.
const STROKE_WIDTH: f64 = 1.0;

/// Successful TeX-to-SVG conversion with intrinsic dimensions.
#[derive(Debug, Clone, PartialEq)]
pub struct MathSvg {
    /// Self-contained SVG markup using outlined glyph paths.
    pub svg: String,
    /// Intrinsic width in logical pixels.
    pub width: f64,
    /// Intrinsic height in logical pixels.
    pub height: f64,
}

/// Typed errors returned by a math renderer adapter.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum MathError {
    /// The TeX source was empty or only whitespace.
    #[error("formula is empty")]
    Empty,
    /// The TeX source exceeded the configured input limit.
    #[error("formula is too long")]
    TooLarge,
    /// The active foreground color was not a supported hex color.
    #[error("unsupported formula color")]
    Color,
    /// TeX parsing failed with a diagnostic message.
    #[error("formula parse error: {0}")]
    Parse(String),
    /// Layout validation failed with a diagnostic message.
    #[error("formula layout error: {0}")]
    Layout(String),
    /// SVG output could not be produced safely.
    #[error("formula SVG error: {0}")]
    Svg(String),
}

/// Adapter contract for converting TeX source into theme-colored SVG.
pub trait MathRenderer: Send + Sync {
    /// Typesets `tex` as inline or display math using foreground `color`.
    ///
    /// # Errors
    ///
    /// Returns a typed [`MathError`] when input limits, parsing, layout, or
    /// SVG generation fail.
    fn render(&self, tex: &str, display: bool, color: &str) -> Result<MathSvg, MathError>;
}

/// RaTeX-backed pure-Rust math renderer.
#[derive(Debug, Clone, Copy, Default)]
pub struct RatexMathRenderer;

impl MathRenderer for RatexMathRenderer {
    fn render(&self, tex: &str, display: bool, color: &str) -> Result<MathSvg, MathError> {
        if tex.trim().is_empty() {
            return Err(MathError::Empty);
        }
        if tex.chars().count() > MAX_TEX_LENGTH {
            return Err(MathError::TooLarge);
        }
        let color = Color::from_hex(color).ok_or(MathError::Color)?;
        let ast = parse(tex).map_err(|error| MathError::Parse(error.to_string()))?;
        let style = if display {
            MathStyle::Display
        } else {
            MathStyle::Text
        };
        let layout_options = LayoutOptions::default().with_style(style).with_color(color);
        let layout_box = layout(&ast, &layout_options);
        validate_layout(&layout_box).map_err(MathError::Layout)?;
        let display_list = to_display_list(&layout_box);
        let svg_options = SvgOptions {
            font_size: BASE_FONT_SIZE,
            padding: SVG_PADDING,
            stroke_width: STROKE_WIDTH,
            embed_glyphs: true,
            font_dir: String::new(),
        };
        let svg = render_to_svg_with_color_syntax(&display_list, &svg_options, SvgColorSyntax::Rgb);
        let width = 2.0f64.mul_add(SVG_PADDING, display_list.width * BASE_FONT_SIZE);
        let height = 2.0f64.mul_add(
            SVG_PADDING,
            (display_list.height + display_list.depth) * BASE_FONT_SIZE,
        );
        if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
            return Err(MathError::Svg("invalid formula dimensions".to_owned()));
        }
        Ok(MathSvg { svg, width, height })
    }
}

#[cfg(test)]
mod tests {
    use super::{MathError, MathRenderer, RatexMathRenderer, SVG_PADDING};
    use crate::capabilities::math_renderer::MAX_TEX_LENGTH;

    #[test]
    fn representative_formula_produces_dimensioned_svg() {
        let renderer = RatexMathRenderer;
        let result = renderer
            .render("x^2 + y^2 = z^2", false, "#112233")
            .unwrap();
        assert!(result.svg.starts_with("<svg "));
        assert!(result.svg.contains("</svg>"));
        assert!(result.svg.contains("rgb(17,34,51)"));
        assert!(result.width > 0.0);
        assert!(result.height > 0.0);
        assert!(result.width >= 2.0 * SVG_PADDING);
        assert!(result.height >= 2.0 * SVG_PADDING);
    }

    #[test]
    fn display_mode_and_color_are_reflected() {
        let renderer = RatexMathRenderer;
        let inline = renderer.render(r"\sum_i i", false, "#000000").unwrap();
        let display = renderer.render(r"\sum_i i", true, "#ffffff").unwrap();
        assert!(display.svg.contains("rgb(255,255,255)"));
        assert!(inline.height <= display.height);
    }

    #[test]
    fn malformed_unsupported_and_limited_inputs_return_typed_errors() {
        let renderer = RatexMathRenderer;
        assert_eq!(
            renderer.render("   ", false, "#000000"),
            Err(MathError::Empty)
        );
        assert_eq!(renderer.render("x", false, "black"), Err(MathError::Color));
        assert_eq!(
            renderer.render(&"x".repeat(MAX_TEX_LENGTH + 1), false, "#000000"),
            Err(MathError::TooLarge)
        );
        assert!(matches!(
            renderer.render(r"\frac{", false, "#000000"),
            Err(MathError::Parse(_))
        ));
    }
}
