//! Optional LaTeX math capability.
//!
//! Enables `pulldown-cmark` math parsing only when active, preserves exact TeX
//! source in document nodes, typesets formulas through the isolated
//! [`math_renderer`](super::math_renderer) adapter, and contributes
//! declarative SVG preview elements with accessible TeX descriptions and safe
//! literal fallback.

use std::collections::{HashMap, VecDeque};
use std::sync::{LazyLock, Mutex};

use pulldown_cmark::Options;

use crate::capabilities::{Capability, CapabilityDescriptor};
use crate::markdown::Inline;
use crate::preview::{
    PreviewContext, PreviewElement, PreviewElementDisplay, PreviewElementKind, SvgElement,
};
use crate::typography::ReadTypography;

use super::math_renderer::{MathError, MathRenderer, MathSvg, RatexMathRenderer};

/// Default maximum number of retained formula results.
pub const DEFAULT_FORMULA_CACHE_LIMIT: usize = 128;

/// Bounded cache key for one formula rendering configuration.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct FormulaCacheKey {
    /// Exact TeX source text.
    pub source: String,
    /// Whether the formula is display math.
    pub display: bool,
    /// Active theme foreground color.
    pub foreground: String,
    /// Effective formula font size stored in tenths of a logical pixel.
    font_size_tenths: i32,
    /// Device scale factor stored as raw IEEE-754 bits for hashing.
    scale_bits: u64,
}

impl FormulaCacheKey {
    /// Creates a cache key from TeX source, display mode, foreground, font size, and scale.
    #[must_use]
    pub fn new(
        source: impl Into<String>,
        display: bool,
        foreground: impl Into<String>,
        font_size: f64,
        scale: f64,
    ) -> Self {
        Self {
            source: source.into(),
            display,
            foreground: foreground.into(),
            font_size_tenths: quantize_font_size(font_size),
            scale_bits: scale.to_bits(),
        }
    }

    /// Returns the scale factor encoded by this key.
    #[must_use]
    pub const fn scale(&self) -> f64 {
        f64::from_bits(self.scale_bits)
    }

    /// Returns the quantized effective formula font size in logical pixels.
    #[must_use]
    pub fn font_size(&self) -> f64 {
        f64::from(self.font_size_tenths) / 10.0
    }
}

/// Quantizes a formula font size to stable tenths of a logical pixel.
#[allow(clippy::cast_possible_truncation)]
fn quantize_font_size(font_size: f64) -> i32 {
    if !font_size.is_finite() || font_size <= 0.0 {
        return 0;
    }
    (font_size * 10.0).round().clamp(1.0, f64::from(i32::MAX)) as i32
}

/// Bounded formula result cache keyed by source, mode, color, and scale.
#[derive(Debug)]
pub struct FormulaCache {
    limit: usize,
    entries: HashMap<FormulaCacheKey, Result<MathSvg, MathError>>,
    order: VecDeque<FormulaCacheKey>,
}

impl FormulaCache {
    /// Creates a cache retaining at most `limit` entries (minimum one).
    #[must_use]
    pub fn new(limit: usize) -> Self {
        Self {
            limit: limit.max(1),
            entries: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    /// Returns the number of cached results.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Reports whether the cache is empty.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Returns a cached result or renders, stores, and returns a fresh result.
    ///
    /// # Errors
    ///
    /// Returns the renderer's typed error, also cached for repeated lookups.
    pub fn get_or_render(
        &mut self,
        renderer: &dyn MathRenderer,
        key: FormulaCacheKey,
    ) -> Result<MathSvg, MathError> {
        if let Some(cached) = self.entries.get(&key) {
            return cached.clone();
        }
        let result = renderer.render(&key.source, key.display, &key.foreground, key.font_size());
        if self.entries.len() >= self.limit
            && let Some(oldest) = self.order.pop_front()
        {
            self.entries.remove(&oldest);
        }
        self.entries.insert(key.clone(), result.clone());
        self.order.push_back(key);
        result
    }
}

/// Shared process-wide formula cache.
static FORMULA_CACHE: LazyLock<Mutex<FormulaCache>> =
    LazyLock::new(|| Mutex::new(FormulaCache::new(DEFAULT_FORMULA_CACHE_LIMIT)));

/// Capability contributing opt-in inline and display LaTeX formulas.
#[derive(Debug, Clone, Copy, Default)]
pub struct MathCapability;

impl Capability for MathCapability {
    fn descriptor(&self) -> CapabilityDescriptor {
        CapabilityDescriptor::new(
            "math",
            "LaTeX Math",
            "Render inline $...$ and display $$...$$ LaTeX formulas in Read view",
            true,
        )
    }

    fn parser_options(&self) -> Options {
        Options::ENABLE_MATH
    }

    fn preview_inline(&self, inline: &Inline, context: &PreviewContext) -> Option<PreviewElement> {
        let Inline::Math { tex, display } = inline else {
            return None;
        };
        Some(math_preview_element(tex, *display, context))
    }
}

/// Builds a declarative SVG preview element or literal fallback for one formula.
fn math_preview_element(tex: &str, display: bool, context: &PreviewContext) -> PreviewElement {
    let font_size = ReadTypography::new(context.body_font_size).math_font_size(display);
    let key = FormulaCacheKey::new(
        tex,
        display,
        context.foreground_color.clone(),
        font_size,
        context.scale,
    );
    let result = {
        let mut cache = FORMULA_CACHE
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        cache.get_or_render(&RatexMathRenderer, key)
    };
    let kind = match result {
        Ok(rendered) => PreviewElementKind::Svg(SvgElement {
            svg: rendered.svg,
            width: rendered.width,
            height: rendered.height,
            baseline_offset: rendered.baseline_offset,
        }),
        Err(_) => PreviewElementKind::Unsupported,
    };
    PreviewElement {
        capability_id: "math".to_owned(),
        accessible_source: format!("LaTeX formula: {tex}"),
        fallback_text: formula_fallback_text(tex, display),
        display: if display {
            PreviewElementDisplay::BlockCentered
        } else {
            PreviewElementDisplay::Inline
        },
        kind,
    }
}

/// Formats the literal source and concise notice shown when rendering fails.
fn formula_fallback_text(tex: &str, display: bool) -> String {
    if display {
        format!("$${tex}$$ — Formula could not be rendered")
    } else {
        format!("${tex}$ — Formula could not be rendered")
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::{FormulaCache, FormulaCacheKey, MathCapability, formula_fallback_text};
    use crate::capabilities::math_renderer::{MathError, MathRenderer, MathSvg, RatexMathRenderer};
    use crate::capabilities::{
        Capability, FeatureSet, RequestedPreferences, descriptor_for, registry_descriptors,
    };
    use crate::markdown::{Block, Inline, parse_markdown_with};
    use crate::preview::{
        PreviewContent, PreviewContext, PreviewElementDisplay, PreviewElementKind,
        render_document_with, render_document_with_context,
    };

    struct CountingRenderer {
        calls: AtomicUsize,
    }

    impl CountingRenderer {
        fn new() -> Self {
            Self {
                calls: AtomicUsize::new(0),
            }
        }

        fn calls(&self) -> usize {
            self.calls.load(Ordering::SeqCst)
        }
    }

    impl MathRenderer for CountingRenderer {
        fn render(
            &self,
            tex: &str,
            _display: bool,
            _color: &str,
            _font_size: f64,
        ) -> Result<MathSvg, MathError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            if tex == "bad" {
                return Err(MathError::Parse("bad".to_owned()));
            }
            Ok(MathSvg {
                svg: format!("<svg>{tex}</svg>"),
                width: 10.0,
                height: 5.0,
                baseline_offset: 0.0,
            })
        }
    }

    fn math_features(enabled: bool) -> FeatureSet {
        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested("toc", false));
        assert!(requested.set_requested("math", enabled));
        FeatureSet::from_requested(&requested)
    }

    #[test]
    fn math_descriptor_is_registered_and_enabled_by_default() {
        let descriptor = descriptor_for("math").expect("math descriptor");
        assert_eq!(descriptor.label, "LaTeX Math");
        assert!(descriptor.description.contains("$...$"));
        assert!(descriptor.description.contains("$$...$$"));
        assert!(descriptor.default_enabled);
        assert!(descriptor.availability.is_available());
        assert!(registry_descriptors().iter().any(|d| d.id == "math"));
        assert_eq!(
            MathCapability.parser_options(),
            pulldown_cmark::Options::ENABLE_MATH
        );
    }

    #[test]
    fn parser_options_enable_math_only_when_active_and_available() {
        let disabled = math_features(false);
        assert!(
            !disabled
                .parser_options()
                .contains(pulldown_cmark::Options::ENABLE_MATH)
        );
        let enabled = math_features(true);
        assert!(
            enabled
                .parser_options()
                .contains(pulldown_cmark::Options::ENABLE_MATH)
        );

        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested("math", true));
        let unavailable = vec![
            MathCapability
                .descriptor()
                .unavailable("Typesetter unavailable"),
        ];
        let resolved = FeatureSet::resolve(&unavailable, &requested);
        assert!(!resolved.is_active("math"));
    }

    #[test]
    fn preview_emits_svg_elements_for_inline_and_display_math() {
        let document = parse_markdown_with(
            "Before $a^2 + b^2 = c^2$ after\n\n$$\\int_0^1 x^2 dx$$",
            &math_features(true),
        );
        let preview = render_document_with(&document, &math_features(true));
        let elements: Vec<_> = preview.elements().collect();
        assert_eq!(elements.len(), 2);
        assert_eq!(elements[0].display, PreviewElementDisplay::Inline);
        assert_eq!(elements[1].display, PreviewElementDisplay::BlockCentered);
        assert!(elements[0].accessible_source.contains("a^2 + b^2 = c^2"));
        assert!(elements[1].accessible_source.contains("\\int_0^1 x^2 dx"));
        for element in &elements {
            match &element.kind {
                PreviewElementKind::Svg(svg) => {
                    assert!(svg.svg.contains("<svg"));
                    assert!(svg.width > 0.0);
                    assert!(svg.height > 0.0);
                }
                PreviewElementKind::Unsupported => panic!("expected rendered SVG"),
            }
        }
        assert!(preview.text().contains("Before "));
        assert!(preview.text().contains(" after\n"));
    }

    #[test]
    fn malformed_math_falls_back_with_literal_source_and_notice() {
        let features = math_features(true);
        let document = parse_markdown_with("Before $\\unknowncommand$ after", &features);
        let preview = render_document_with(&document, &features);
        let element = preview.elements().next().expect("fallback element");
        assert_eq!(element.kind, PreviewElementKind::Unsupported);
        assert_eq!(
            element.fallback_text,
            formula_fallback_text("\\unknowncommand", false)
        );
        assert!(
            element
                .fallback_text
                .contains("Formula could not be rendered")
        );
        assert!(preview.text().contains("Before "));
        assert!(preview.text().contains(" after\n"));
    }

    #[test]
    fn disabled_math_keeps_literal_source_without_elements() {
        let features = math_features(false);
        let body = "Inline $x^2$ and $$\\sum_i i$$";
        let document = parse_markdown_with(body, &features);
        assert_eq!(document, crate::markdown::parse_markdown(body));
        let preview = render_document_with(&document, &features);
        assert_eq!(preview.elements().count(), 0);
        assert_eq!(preview.text(), "Inline $x^2$ and $$\\sum_i i$$\n");
    }

    #[test]
    fn cache_reuses_hits_caches_errors_and_separates_keys() {
        let renderer = CountingRenderer::new();
        let mut cache = FormulaCache::new(2);
        let key = FormulaCacheKey::new("x^2", false, "#000000", 16.0, 1.0);
        assert!(cache.get_or_render(&renderer, key.clone()).is_ok());
        assert!(cache.get_or_render(&renderer, key).is_ok());
        assert_eq!(renderer.calls(), 1);
        assert_eq!(cache.len(), 1);

        let bad = FormulaCacheKey::new("bad", false, "#000000", 16.0, 1.0);
        assert!(cache.get_or_render(&renderer, bad.clone()).is_err());
        assert!(cache.get_or_render(&renderer, bad).is_err());
        assert_eq!(renderer.calls(), 2);

        let edited = FormulaCacheKey::new("x^3", false, "#000000", 16.0, 1.0);
        assert!(cache.get_or_render(&renderer, edited).is_ok());
        assert_eq!(cache.len(), 2);
        assert_eq!(renderer.calls(), 3);

        let theme = FormulaCacheKey::new("x^3", false, "#ffffff", 16.0, 1.0);
        assert!(cache.get_or_render(&renderer, theme).is_ok());
        assert_eq!(cache.len(), 2);
        let scale = FormulaCacheKey::new("x^3", false, "#ffffff", 16.0, 2.0);
        assert_eq!(scale.scale(), 2.0);
        assert!(cache.get_or_render(&renderer, scale).is_ok());
        assert_eq!(renderer.calls(), 5);

        let resized = FormulaCacheKey::new("x^3", false, "#ffffff", 20.0, 2.0);
        assert_eq!(resized.font_size(), 20.0);
        assert!(cache.get_or_render(&renderer, resized).is_ok());
        assert_eq!(renderer.calls(), 6);

        let quantized = FormulaCacheKey::new("x^3", false, "#ffffff", 20.04, 2.0);
        assert_eq!(quantized.font_size(), 20.0);
        assert!(cache.get_or_render(&renderer, quantized).is_ok());
        assert_eq!(renderer.calls(), 6);
    }

    #[test]
    fn parser_produces_math_nodes_only_through_feature_aware_entry_point() {
        let body = "Text $a+b$ and $$c+d$$";
        let strict = crate::markdown::parse_markdown(body);
        assert_eq!(strict, parse_markdown_with(body, &math_features(false)));
        assert!(!format!("{strict:?}").contains("Math"));

        let features = math_features(true);
        let parsed = parse_markdown_with(body, &features);
        assert!(format!("{parsed:?}").contains("Math"));
        assert_eq!(parsed, parse_markdown_with(body, &features));

        let Block::Paragraph(inlines) = &parsed.blocks[0] else {
            panic!("expected paragraph");
        };
        assert!(inlines.iter().any(|inline| matches!(
            inline,
            Inline::Math {
                tex,
                display: false
            } if tex == "a+b"
        )));
        assert!(inlines.iter().any(|inline| matches!(
            inline,
            Inline::Math {
                tex,
                display: true
            } if tex == "c+d"
        )));
    }

    #[test]
    fn rendering_rasterizes_valid_svg_with_shared_helper() {
        let rendered = RatexMathRenderer
            .render(r"\sqrt{x}", false, "#000000", 16.0)
            .unwrap();
        let raster = crate::svg::rasterize_svg(&rendered.svg, 1.0).unwrap();
        assert!(raster.width > 0);
        assert!(raster.height > 0);
        assert_eq!(
            raster.pixels.len(),
            (raster.width * raster.height * 4) as usize
        );
    }

    #[test]
    fn preview_items_keep_element_order() {
        let features = math_features(true);
        let document = parse_markdown_with("A $x$ B", &features);
        let preview = render_document_with(&document, &features);
        let kinds: Vec<&str> = preview
            .items
            .iter()
            .map(|item| match item {
                PreviewContent::Run(_) => "run",
                PreviewContent::Element(_) => "element",
            })
            .collect();
        assert_eq!(kinds, vec!["run", "element", "run", "run"]);
    }

    #[test]
    fn math_parsing_never_modifies_note_bytes_or_strict_baseline() {
        let temp = crate::test_support::TempDir::new("math-note");
        let path = temp.path().join("formula.md");
        let contents = "---\ntitle: Formula\n---\n\n# Math\n\nInline $a^2$ and display $$b^2$$\n";
        std::fs::write(&path, contents).unwrap();
        let before = std::fs::read(&path).unwrap();
        let note = crate::note::load_note(&path).unwrap();
        assert_eq!(
            crate::markdown::parse_markdown(&note.body),
            parse_markdown_with(&note.body, &math_features(false))
        );
        let parsed = parse_markdown_with(&note.body, &math_features(true));
        assert!(format!("{parsed:?}").contains("Math"));
        let preview = render_document_with(&parsed, &math_features(true));
        assert_eq!(preview.elements().count(), 2);
        assert_eq!(std::fs::read(&path).unwrap(), before);
    }

    #[test]
    fn math_elements_scale_with_context_body_font_size() {
        let features = math_features(true);
        let document = parse_markdown_with("Inline $x^2$ and $$\\sum_i i$$", &features);
        let small = render_document_with_context(
            &document,
            &features,
            &PreviewContext {
                body_font_size: 12.0,
                ..PreviewContext::default()
            },
        );
        let large = render_document_with_context(
            &document,
            &features,
            &PreviewContext {
                body_font_size: 24.0,
                ..PreviewContext::default()
            },
        );
        let mut small_elements = small.elements();
        let mut large_elements = large.elements();
        let small_inline = match &small_elements.next().expect("inline").kind {
            PreviewElementKind::Svg(svg) => svg,
            PreviewElementKind::Unsupported => panic!("expected rendered inline math"),
        };
        let large_inline = match &large_elements.next().expect("inline").kind {
            PreviewElementKind::Svg(svg) => svg,
            PreviewElementKind::Unsupported => panic!("expected rendered inline math"),
        };
        assert!(large_inline.width > small_inline.width);
        assert!(large_inline.height > small_inline.height);
        let small_display = match &small_elements.next().expect("display").kind {
            PreviewElementKind::Svg(svg) => svg,
            PreviewElementKind::Unsupported => panic!("expected rendered display math"),
        };
        let large_display = match &large_elements.next().expect("display").kind {
            PreviewElementKind::Svg(svg) => svg,
            PreviewElementKind::Unsupported => panic!("expected rendered display math"),
        };
        assert!(large_display.height > small_display.height);
        assert!(large_display.width > small_display.width);
    }

    #[test]
    fn context_scale_and_color_do_not_change_disabled_output() {
        let document = parse_markdown_with("$x$", &math_features(false));
        let preview = render_document_with_context(
            &document,
            &math_features(false),
            &PreviewContext {
                foreground_color: "#ffffff".to_owned(),
                background_color: "#000000".to_owned(),
                high_contrast: true,
                scale: 2.0,
                body_font_size: 20.0,
                font_family: "Cantarell".to_owned(),
            },
        );
        assert_eq!(preview.elements().count(), 0);
    }
}
