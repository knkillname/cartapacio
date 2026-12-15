//! Isolated pure-Rust Mermaid-to-SVG adapter.
//!
//! All crate-specific `mermaid-rs-renderer` calls live here so the capability,
//! preview model, shared SVG pipeline, and GTK layer remain independent from
//! renderer internals. Rendering is in-process and offline with source-size
//! limits and typed errors.

use std::panic::{AssertUnwindSafe, catch_unwind};

use mermaid_rs_renderer::{
    LayoutConfig, Theme, compute_layout, measure_svg_dimensions, parse_mermaid_strict, render_svg,
};

/// Maximum Mermaid source length accepted for one diagram.
pub const MAX_MERMAID_SOURCE_CHARS: usize = 4000;

/// Theme palette inputs supplied by the Read view.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct MermaidPalette {
    /// Active foreground color in `#rrggbb` form.
    pub foreground: String,
    /// Active page background color in `#rrggbb` form.
    pub background: String,
    /// Whether the active theme uses high contrast.
    pub high_contrast: bool,
}

impl MermaidPalette {
    /// Creates a palette from explicit colors and contrast state.
    #[must_use]
    pub fn new(
        foreground: impl Into<String>,
        background: impl Into<String>,
        high_contrast: bool,
    ) -> Self {
        Self {
            foreground: foreground.into(),
            background: background.into(),
            high_contrast,
        }
    }

    /// Adapts a generic preview context into Mermaid palette inputs.
    #[must_use]
    pub fn from_context(context: &crate::preview::PreviewContext) -> Self {
        Self::new(
            context.foreground_color.clone(),
            context.background_color.clone(),
            context.high_contrast,
        )
    }
}

/// Successful Mermaid-to-SVG conversion with intrinsic dimensions.
#[derive(Debug, Clone, PartialEq)]
pub struct DiagramSvg {
    /// Self-contained SVG diagram markup.
    pub svg: String,
    /// Intrinsic width in logical pixels.
    pub width: f64,
    /// Intrinsic height in logical pixels.
    pub height: f64,
}

/// Typed errors returned by a Mermaid renderer adapter.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum MermaidError {
    /// The diagram source was empty or only whitespace.
    #[error("diagram source is empty")]
    Empty,
    /// The diagram source exceeded the configured input limit.
    #[error("diagram source is too long")]
    TooLong,
    /// The diagram type is not supported by this renderer.
    #[error("unsupported Mermaid diagram: {0}")]
    Unsupported(String),
    /// The Mermaid source could not be parsed.
    #[error("diagram parse error: {0}")]
    Parse(String),
    /// Layout or SVG rendering failed.
    #[error("diagram render error: {0}")]
    Render(String),
}

/// Adapter contract for rendering Mermaid source with a theme palette.
pub trait MermaidRenderer: Send + Sync {
    /// Renders `source` to an SVG diagram using `palette`.
    ///
    /// # Errors
    ///
    /// Returns a typed [`MermaidError`] for limits, unsupported diagrams,
    /// parse failures, or renderer failures.
    fn render(&self, source: &str, palette: &MermaidPalette) -> Result<DiagramSvg, MermaidError>;
}

/// Pure-Rust Mermaid renderer backed by `mermaid-rs-renderer`.
#[derive(Debug, Clone, Copy, Default)]
pub struct PureRustMermaidRenderer;

impl MermaidRenderer for PureRustMermaidRenderer {
    fn render(&self, source: &str, palette: &MermaidPalette) -> Result<DiagramSvg, MermaidError> {
        render_impl(source, palette)
    }
}

/// Renders one diagram with input validation and panic containment.
fn render_impl(source: &str, palette: &MermaidPalette) -> Result<DiagramSvg, MermaidError> {
    if source.trim().is_empty() {
        return Err(MermaidError::Empty);
    }
    if source.chars().count() > MAX_MERMAID_SOURCE_CHARS {
        return Err(MermaidError::TooLong);
    }
    let header = diagram_type(source);
    if !is_supported_header(header) {
        return Err(MermaidError::Unsupported(if header.is_empty() {
            "missing diagram header".to_owned()
        } else {
            header.to_owned()
        }));
    }
    catch_unwind(AssertUnwindSafe(|| render_mermaid(source, palette)))
        .unwrap_or_else(|_| Err(MermaidError::Render("renderer panicked".to_owned())))
}

/// Runs the pure-Rust Mermaid parse, layout, measurement, and SVG stages.
fn render_mermaid(source: &str, palette: &MermaidPalette) -> Result<DiagramSvg, MermaidError> {
    let parsed =
        parse_mermaid_strict(source).map_err(|error| MermaidError::Parse(error.to_string()))?;
    let theme = adapted_theme(palette);
    let layout_config = LayoutConfig::default();
    let layout = compute_layout(&parsed.graph, &theme, &layout_config);
    let dimensions = measure_svg_dimensions(&layout, &layout_config, None);
    let width = f64::from(dimensions.width);
    let height = f64::from(dimensions.height);
    if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
        return Err(MermaidError::Render(
            "diagram has invalid dimensions".to_owned(),
        ));
    }
    let svg = render_svg(&layout, &theme, &layout_config);
    Ok(DiagramSvg { svg, width, height })
}

/// Returns the first non-comment line's leading diagram keyword.
#[must_use]
pub fn diagram_type(source: &str) -> &str {
    source
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && !line.starts_with("%%"))
        .and_then(|line| line.split_whitespace().next())
        .unwrap_or("")
}

/// Reports whether a Mermaid header is within the supported adapter scope.
fn is_supported_header(header: &str) -> bool {
    matches!(
        header,
        "flowchart"
            | "graph"
            | "sequenceDiagram"
            | "classDiagram"
            | "stateDiagram"
            | "stateDiagram-v2"
            | "erDiagram"
            | "pie"
            | "journey"
            | "gantt"
            | "timeline"
            | "mindmap"
            | "gitGraph"
            | "quadrantChart"
            | "xychart-beta"
            | "requirementDiagram"
            | "C4Context"
            | "C4Container"
            | "C4Component"
            | "sankey-beta"
            | "zenuml"
            | "block-beta"
            | "packet-beta"
            | "kanban"
            | "architecture-beta"
            | "radar-beta"
            | "treemap-beta"
    )
}

/// Adapts the Mermaid theme colors to the active Read-view palette.
fn adapted_theme(palette: &MermaidPalette) -> Theme {
    let dark = is_dark_color(&palette.background);
    let mut theme = if dark { Theme::dark() } else { Theme::modern() };
    "sans-serif".clone_into(&mut theme.font_family);
    theme.background.clone_from(&palette.background);
    theme.text_color.clone_from(&palette.foreground);
    theme.primary_text_color.clone_from(&palette.foreground);
    if palette.high_contrast {
        theme.primary_color.clone_from(&palette.background);
        theme.secondary_color.clone_from(&palette.background);
        theme.tertiary_color.clone_from(&palette.background);
        theme.primary_border_color.clone_from(&palette.foreground);
        theme.line_color.clone_from(&palette.foreground);
        theme.edge_label_background.clone_from(&palette.background);
        theme.cluster_background.clone_from(&palette.background);
        theme.cluster_border.clone_from(&palette.foreground);
        theme.sequence_actor_fill.clone_from(&palette.background);
        theme.sequence_actor_border.clone_from(&palette.foreground);
        theme.sequence_actor_line.clone_from(&palette.foreground);
        theme.sequence_note_fill.clone_from(&palette.background);
        theme.sequence_note_border.clone_from(&palette.foreground);
        theme
            .sequence_activation_fill
            .clone_from(&palette.background);
        theme
            .sequence_activation_border
            .clone_from(&palette.foreground);
    } else if dark {
        "#262626".clone_into(&mut theme.primary_color);
        "#3a3a3a".clone_into(&mut theme.secondary_color);
        "#1f1f1f".clone_into(&mut theme.tertiary_color);
        "#a8a8a8".clone_into(&mut theme.primary_border_color);
        "#d0d0d0".clone_into(&mut theme.line_color);
        "#2b2b2b".clone_into(&mut theme.edge_label_background);
        "#222222".clone_into(&mut theme.cluster_background);
        "#8a8a8a".clone_into(&mut theme.cluster_border);
        "#262626".clone_into(&mut theme.sequence_actor_fill);
        "#d0d0d0".clone_into(&mut theme.sequence_actor_border);
        "#bdbdbd".clone_into(&mut theme.sequence_actor_line);
        "#333333".clone_into(&mut theme.sequence_note_fill);
        "#bdbdbd".clone_into(&mut theme.sequence_note_border);
        "#3a3a3a".clone_into(&mut theme.sequence_activation_fill);
        "#d0d0d0".clone_into(&mut theme.sequence_activation_border);
    }
    theme
}

/// Estimates whether a `#rrggbb` background is dark from relative luminance.
fn is_dark_color(color: &str) -> bool {
    let hex = color
        .trim()
        .strip_prefix('#')
        .unwrap_or_else(|| color.trim());
    if hex.len() != 6 {
        return false;
    }
    let Ok(red) = u8::from_str_radix(&hex[0..2], 16) else {
        return false;
    };
    let Ok(green) = u8::from_str_radix(&hex[2..4], 16) else {
        return false;
    };
    let Ok(blue) = u8::from_str_radix(&hex[4..6], 16) else {
        return false;
    };
    let luminance = 0.0722f64.mul_add(
        f64::from(blue),
        0.7152f64.mul_add(f64::from(green), 0.2126 * f64::from(red)),
    );
    luminance < 128.0
}

#[cfg(test)]
mod tests {
    use super::{
        MAX_MERMAID_SOURCE_CHARS, MermaidError, MermaidPalette, MermaidRenderer,
        PureRustMermaidRenderer, adapted_theme, is_dark_color,
    };

    const FLOWCHART: &str = "flowchart LR\n    A[Start] --> B{Decision}\n    B -->|Yes| C[OK]";
    const SEQUENCE: &str = "sequenceDiagram\n    Alice->>Bob: Hello\n    Bob-->>Alice: Hi";

    #[test]
    fn supported_flowchart_and_sequence_render_to_svg() {
        let renderer = PureRustMermaidRenderer;
        let palette = MermaidPalette::new("#000000", "#ffffff", false);
        let flowchart = renderer.render(FLOWCHART, &palette).unwrap();
        assert!(flowchart.svg.contains("<svg"));
        assert!(flowchart.svg.contains("</svg>"));
        assert!(flowchart.width > 0.0);
        assert!(flowchart.height > 0.0);
        let sequence = renderer.render(SEQUENCE, &palette).unwrap();
        assert!(sequence.svg.contains("<svg"));
        assert!(sequence.svg.contains("Hello"));
    }

    #[test]
    fn palette_changes_background_foreground_and_contrast() {
        let renderer = PureRustMermaidRenderer;
        let light = MermaidPalette::new("#111111", "#ffffff", false);
        let dark = MermaidPalette::new("#eeeeee", "#1d1d1d", false);
        let contrast = MermaidPalette::new("#ffffff", "#000000", true);
        let light_svg = renderer.render(FLOWCHART, &light).unwrap().svg;
        let dark_svg = renderer.render(FLOWCHART, &dark).unwrap().svg;
        let contrast_svg = renderer.render(FLOWCHART, &contrast).unwrap().svg;
        assert!(light_svg.contains("#ffffff"));
        assert!(light_svg.contains("#111111"));
        assert!(dark_svg.contains("#1d1d1d"));
        assert!(dark_svg.contains("#eeeeee"));
        assert!(contrast_svg.contains("#000000"));
        assert!(contrast_svg.contains("#ffffff"));
        assert!(is_dark_color("#1d1d1d"));
        assert!(!is_dark_color("#ffffff"));
        let theme = adapted_theme(&contrast);
        assert_eq!(theme.primary_border_color, "#ffffff");
    }

    #[test]
    fn invalid_unsupported_empty_and_oversized_sources_return_typed_errors() {
        let renderer = PureRustMermaidRenderer;
        let palette = MermaidPalette::new("#000000", "#ffffff", false);
        assert_eq!(renderer.render("   ", &palette), Err(MermaidError::Empty));
        assert_eq!(
            renderer.render(&"A".repeat(MAX_MERMAID_SOURCE_CHARS + 1), &palette),
            Err(MermaidError::TooLong)
        );
        assert!(matches!(
            renderer.render("notADiagram\nA --> B", &palette),
            Err(MermaidError::Unsupported(_))
        ));
        assert!(matches!(
            renderer.render("flowchart LR\nA -->", &palette),
            Err(MermaidError::Parse(_))
        ));
    }

    #[test]
    fn rendered_diagram_rasterizes_with_shared_svg_helper() {
        let renderer = PureRustMermaidRenderer;
        let palette = MermaidPalette::new("#000000", "#ffffff", false);
        let diagram = renderer.render(FLOWCHART, &palette).unwrap();
        let raster = crate::svg::rasterize_svg(&diagram.svg, 1.0).unwrap();
        assert!(raster.width > 0);
        assert!(raster.height > 0);
        assert_eq!(
            raster.pixels.len(),
            (raster.width * raster.height * 4) as usize
        );
    }
}
