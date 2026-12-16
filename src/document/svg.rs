//! Shared pure-Rust SVG rasterization for embedded preview elements.
//!
//! Capabilities such as LaTeX math and Mermaid diagrams produce SVG markup.
//! This module parses that markup with `usvg`, renders it with `resvg` into
//! demultiplied RGBA pixels, and reports both pixel and logical dimensions so
//! the GTK layer can create a `GdkMemoryTexture` without depending on SVG
//! crates itself.

use std::sync::LazyLock;

use resvg::usvg;

/// Maximum pixel dimension allowed for one rasterized image.
const MAX_PIXEL_DIMENSION: f64 = 4096.0;

/// Shared system-font resolver used by SVG text such as Mermaid labels.
static SYSTEM_FONTS: LazyLock<usvg::FontdbResolver> = LazyLock::new(usvg::FontdbResolver::system);

/// Rasterized SVG image with pixel buffer and logical display dimensions.
#[derive(Debug, Clone, PartialEq)]
pub struct RasterImage {
    /// Texture width in physical pixels.
    pub width: u32,
    /// Texture height in physical pixels.
    pub height: u32,
    /// Logical width in unscaled SVG pixels.
    pub logical_width: f64,
    /// Logical height in unscaled SVG pixels.
    pub logical_height: f64,
    /// Demultiplied RGBA8888 pixels in row-major order.
    pub pixels: Vec<u8>,
}

/// Errors returned when SVG markup cannot be rasterized.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum SvgRasterError {
    /// The requested scale is non-finite or not positive.
    #[error("invalid raster scale")]
    InvalidScale,
    /// The SVG markup could not be parsed or has invalid dimensions.
    #[error("invalid SVG: {0}")]
    Decode(String),
    /// The rasterized image would exceed safe texture limits.
    #[error("raster image is too large")]
    TooLarge,
}

/// Rasterizes SVG markup at `scale` and returns pixels plus logical dimensions.
///
/// Units are converted with 72 DPI so `pt`-based SVG widths map directly to
/// logical pixels. Excessive pixel dimensions are capped while preserving the
/// logical size so the UI can scale the resulting texture down.
///
/// # Errors
///
/// Returns [`SvgRasterError`] when the scale is invalid, the SVG cannot be
/// decoded, or the image cannot be allocated.
#[allow(clippy::cast_possible_truncation)]
pub fn rasterize_svg(svg: &str, scale: f64) -> Result<RasterImage, SvgRasterError> {
    if !scale.is_finite() || scale <= 0.0 {
        return Err(SvgRasterError::InvalidScale);
    }
    let options = usvg::Options {
        dpi: 72.0,
        ..usvg::Options::default()
    };
    let resolvers = usvg::Resolvers {
        font: &*SYSTEM_FONTS,
        ..usvg::Resolvers::default()
    };
    let tree = usvg::Tree::from_str(svg, &options, &resolvers)
        .map_err(|error| SvgRasterError::Decode(error.to_string()))?;
    let size = tree.size();
    let logical_width = f64::from(size.width());
    let logical_height = f64::from(size.height());
    if !logical_width.is_finite()
        || !logical_height.is_finite()
        || logical_width <= 0.0
        || logical_height <= 0.0
    {
        return Err(SvgRasterError::Decode(
            "SVG has invalid dimensions".to_owned(),
        ));
    }
    let longest = logical_width.max(logical_height);
    let pixel_scale = scale.min(MAX_PIXEL_DIMENSION / longest);
    if !pixel_scale.is_finite() || pixel_scale <= 0.0 {
        return Err(SvgRasterError::TooLarge);
    }
    let width = ceil_dimension(logical_width * pixel_scale)?;
    let height = ceil_dimension(logical_height * pixel_scale)?;
    let mut pixmap =
        resvg::tiny_skia::Pixmap::new(width, height).ok_or(SvgRasterError::TooLarge)?;
    let transform = resvg::tiny_skia::Transform::from_scale(pixel_scale as f32, pixel_scale as f32);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    Ok(RasterImage {
        width,
        height,
        logical_width,
        logical_height,
        pixels: pixmap.take_demultiplied(),
    })
}

/// Converts one scaled dimension to a non-zero pixel count within limits.
fn ceil_dimension(value: f64) -> Result<u32, SvgRasterError> {
    if !value.is_finite() || value <= 0.0 || value > MAX_PIXEL_DIMENSION + 1.0 {
        return Err(SvgRasterError::TooLarge);
    }
    let rounded = value.ceil();
    if rounded <= 0.0 || rounded > f64::from(u32::MAX) {
        return Err(SvgRasterError::TooLarge);
    }
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    Ok(rounded as u32)
}

#[cfg(test)]
mod tests {
    use super::{SvgRasterError, rasterize_svg};

    const RECT_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20" viewBox="0 0 10 20"><rect width="10" height="20" fill="#ff0000"/></svg>"##;

    #[test]
    fn rasterizes_svg_with_scaled_pixels_and_logical_dimensions() {
        let image = rasterize_svg(RECT_SVG, 2.0).unwrap();
        assert_eq!(image.width, 20);
        assert_eq!(image.height, 40);
        assert_eq!(image.logical_width, 10.0);
        assert_eq!(image.logical_height, 20.0);
        assert_eq!(image.pixels.len(), 20 * 40 * 4);
        assert_eq!(&image.pixels[0..4], &[255, 0, 0, 255]);
    }

    #[test]
    fn caps_oversized_rasters_while_preserving_logical_size() {
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="10"><rect width="3000" height="10" fill="#000000"/></svg>"##;
        let image = rasterize_svg(svg, 4.0).unwrap();
        assert!(image.width <= 4096);
        assert_eq!(image.logical_width, 3000.0);
        assert_eq!(image.logical_height, 10.0);
    }

    #[test]
    fn decode_failures_and_invalid_scales_return_errors() {
        assert!(matches!(
            rasterize_svg("not svg", 1.0),
            Err(SvgRasterError::Decode(_))
        ));
        assert!(
            rasterize_svg(
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"></svg>"#,
                1.0
            )
            .is_err()
        );
        assert_eq!(
            rasterize_svg(RECT_SVG, 0.0),
            Err(SvgRasterError::InvalidScale)
        );
        assert_eq!(
            rasterize_svg(RECT_SVG, f64::NAN),
            Err(SvgRasterError::InvalidScale)
        );
    }
}
