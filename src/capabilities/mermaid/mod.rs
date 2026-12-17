//! Optional Mermaid diagram capability.
//!
//! Recognizes fenced `mermaid` code blocks only when active, renders supported
//! diagrams through the isolated [`renderer`]
//! adapter, and contributes declarative SVG preview elements with accessible
//! descriptions and literal fenced-code fallback.

pub mod renderer;

use std::collections::{HashMap, VecDeque};
use std::sync::{LazyLock, Mutex};

use crate::capabilities::{Capability, CapabilityDescriptor};
use crate::document::markdown::Block;
use crate::document::preview::{
    PreviewContext, PreviewElement, PreviewElementDisplay, PreviewElementKind, SvgElement,
};
use crate::i18n::{t, tf};

use self::renderer::{
    DiagramSvg, MermaidError, MermaidPalette, MermaidRenderer, PureRustMermaidRenderer,
    diagram_type,
};

/// Default maximum number of retained diagram results.
pub const DEFAULT_MERMAID_CACHE_LIMIT: usize = 64;

/// Bounded cache key for one Mermaid rendering configuration.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct MermaidCacheKey {
    /// Exact Mermaid source text.
    pub source: String,
    /// Active theme palette and label font family.
    pub palette: MermaidPalette,
    /// Device scale factor stored as raw IEEE-754 bits for hashing.
    scale_bits: u64,
}

impl MermaidCacheKey {
    /// Creates a cache key from source, palette (including font family), and device scale.
    #[must_use]
    pub fn new(source: impl Into<String>, palette: MermaidPalette, scale: f64) -> Self {
        Self {
            source: source.into(),
            palette,
            scale_bits: scale.to_bits(),
        }
    }

    /// Returns the scale factor encoded by this key.
    #[must_use]
    pub const fn scale(&self) -> f64 {
        f64::from_bits(self.scale_bits)
    }
}

/// Bounded diagram result cache keyed by source, palette, and scale.
#[derive(Debug)]
pub struct MermaidCache {
    limit: usize,
    entries: HashMap<MermaidCacheKey, Result<DiagramSvg, MermaidError>>,
    order: VecDeque<MermaidCacheKey>,
}

impl MermaidCache {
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
        renderer: &dyn MermaidRenderer,
        key: MermaidCacheKey,
    ) -> Result<DiagramSvg, MermaidError> {
        if let Some(cached) = self.entries.get(&key) {
            return cached.clone();
        }
        let result = renderer.render(&key.source, &key.palette);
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

/// Shared process-wide Mermaid diagram cache.
static MERMAID_CACHE: LazyLock<Mutex<MermaidCache>> =
    LazyLock::new(|| Mutex::new(MermaidCache::new(DEFAULT_MERMAID_CACHE_LIMIT)));

/// Capability contributing opt-in fenced Mermaid diagrams.
#[derive(Debug, Clone, Copy, Default)]
pub struct MermaidCapability;

impl Capability for MermaidCapability {
    fn descriptor(&self) -> CapabilityDescriptor {
        CapabilityDescriptor::new(
            "mermaid",
            t("Mermaid Diagrams"),
            t("Render fenced mermaid code blocks as diagrams in Read view"),
            true,
        )
    }

    fn preview_block(&self, block: &Block, context: &PreviewContext) -> Option<PreviewElement> {
        let Block::CodeBlock {
            language: Some(language),
            text,
        } = block
        else {
            return None;
        };
        is_mermaid_language(language).then(|| mermaid_preview_element(text, context))
    }
}

/// Reports whether a fence info string names a Mermaid diagram block.
#[must_use]
pub fn is_mermaid_language(language: &str) -> bool {
    language.trim().eq_ignore_ascii_case("mermaid")
}

/// Builds a declarative SVG preview element or fenced-code fallback for one block.
fn mermaid_preview_element(source: &str, context: &PreviewContext) -> PreviewElement {
    let palette = MermaidPalette::from_context(context);
    let key = MermaidCacheKey::new(source, palette, context.scale);
    let result = {
        let mut cache = MERMAID_CACHE
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        cache.get_or_render(&PureRustMermaidRenderer, key)
    };
    let kind = match result {
        Ok(rendered) => PreviewElementKind::Svg(SvgElement {
            svg: rendered.svg,
            width: rendered.width,
            height: rendered.height,
            baseline_offset: 0.0,
        }),
        Err(_) => PreviewElementKind::Unsupported,
    };
    let diagram_kind = diagram_type(source);
    let label = if diagram_kind.is_empty() {
        t("Mermaid diagram")
    } else {
        tf("Mermaid diagram: %1$s", &[&diagram_kind])
    };
    PreviewElement {
        capability_id: "mermaid".to_owned(),
        accessible_source: label,
        fallback_text: mermaid_fallback_text(source),
        display: PreviewElementDisplay::BlockCentered,
        kind,
    }
}

/// Formats the original fenced block plus a concise non-fatal notice.
fn mermaid_fallback_text(source: &str) -> String {
    let body = source.strip_suffix('\n').unwrap_or(source);
    tf(
        "```mermaid\n%1$s\n```\nDiagram could not be rendered",
        &[&body],
    )
}

#[cfg(test)]
mod tests;
