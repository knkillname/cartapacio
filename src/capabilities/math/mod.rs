//! Optional LaTeX math capability.
//!
//! Enables `pulldown-cmark` math parsing only when active, preserves exact TeX
//! source in document nodes, typesets formulas through the isolated
//! [`renderer`] adapter, and contributes
//! declarative SVG preview elements with accessible TeX descriptions and safe
//! literal fallback.

pub mod renderer;

use std::collections::{HashMap, VecDeque};
use std::sync::{LazyLock, Mutex};

use pulldown_cmark::Options;

use crate::capabilities::{Capability, CapabilityDescriptor};
use crate::document::markdown::Inline;
use crate::document::preview::{
    PreviewContext, PreviewElement, PreviewElementDisplay, PreviewElementKind, SvgElement,
};
use crate::i18n::{t, tf};
use crate::theme::ReadTypography;

use self::renderer::{MathError, MathRenderer, MathSvg, RatexMathRenderer};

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
            t("LaTeX Math"),
            t("Render inline $...$ and display $$...$$ LaTeX formulas in Read view"),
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
        accessible_source: tf("LaTeX formula: %1$s", &[&tex]),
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
        tf("$$%1$s$$ — Formula could not be rendered", &[&tex])
    } else {
        tf("$%1$s$ — Formula could not be rendered", &[&tex])
    }
}

#[cfg(test)]
mod tests;
