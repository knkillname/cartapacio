//! Optional Mermaid diagram capability.
//!
//! Recognizes fenced `mermaid` code blocks only when active, renders supported
//! diagrams through the isolated [`mermaid_renderer`](super::mermaid_renderer)
//! adapter, and contributes declarative SVG preview elements with accessible
//! descriptions and literal fenced-code fallback.

use std::collections::{HashMap, VecDeque};
use std::sync::{LazyLock, Mutex};

use crate::capabilities::{Capability, CapabilityDescriptor};
use crate::markdown::Block;
use crate::preview::{
    PreviewContext, PreviewElement, PreviewElementDisplay, PreviewElementKind, SvgElement,
};

use super::mermaid_renderer::{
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
            "Mermaid Diagrams",
            "Render fenced mermaid code blocks as diagrams in Read view",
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
        "Mermaid diagram".to_owned()
    } else {
        format!("Mermaid diagram: {diagram_kind}")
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
    format!("```mermaid\n{body}\n```\nDiagram could not be rendered")
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::{
        MermaidCache, MermaidCacheKey, MermaidCapability, is_mermaid_language,
        mermaid_fallback_text,
    };
    use crate::capabilities::mermaid_renderer::{
        DiagramSvg, MermaidError, MermaidPalette, MermaidRenderer,
    };
    use crate::capabilities::{
        Capability, FeatureSet, RequestedPreferences, descriptor_for, registry_descriptors,
    };
    use crate::markdown::{Block, parse_markdown_with};
    use crate::preview::{
        PreviewContent, PreviewContext, PreviewElementDisplay, PreviewElementKind, PreviewTag,
        render_document_with,
    };

    const FLOWCHART: &str = "flowchart LR\nA[Start] --> B[End]";

    struct CountingMermaidRenderer {
        calls: AtomicUsize,
    }

    impl CountingMermaidRenderer {
        fn new() -> Self {
            Self {
                calls: AtomicUsize::new(0),
            }
        }

        fn calls(&self) -> usize {
            self.calls.load(Ordering::SeqCst)
        }
    }

    impl MermaidRenderer for CountingMermaidRenderer {
        fn render(
            &self,
            source: &str,
            _palette: &MermaidPalette,
        ) -> Result<DiagramSvg, MermaidError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            if source.contains("bad") {
                return Err(MermaidError::Parse("bad".to_owned()));
            }
            Ok(DiagramSvg {
                svg: format!("<svg>{source}</svg>"),
                width: 100.0,
                height: 50.0,
            })
        }
    }

    fn mermaid_features(enabled: bool) -> FeatureSet {
        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested("toc", false));
        assert!(requested.set_requested("mermaid", enabled));
        FeatureSet::from_requested(&requested)
    }

    fn code_block(language: Option<&str>, text: &str) -> Block {
        Block::CodeBlock {
            language: language.map(str::to_owned),
            text: text.to_owned(),
        }
    }

    #[test]
    fn mermaid_descriptor_is_registered_and_enabled_by_default() {
        let descriptor = descriptor_for("mermaid").expect("mermaid descriptor");
        assert_eq!(descriptor.id, "mermaid");
        assert_eq!(descriptor.label, "Mermaid Diagrams");
        assert!(descriptor.default_enabled);
        assert!(descriptor.availability.is_available());
        assert!(registry_descriptors().iter().any(|d| d.id == "mermaid"));
    }

    #[test]
    fn fence_recognition_trims_and_ignores_case() {
        assert!(is_mermaid_language("mermaid"));
        assert!(is_mermaid_language("  Mermaid "));
        assert!(is_mermaid_language("\tMERMAID\n"));
        assert!(!is_mermaid_language("javascript"));
        assert!(!is_mermaid_language("text"));
        assert!(!is_mermaid_language(""));
        assert!(!is_mermaid_language("mermaid-extra"));
    }

    #[test]
    fn enabled_mermaid_block_emits_svg_element_with_accessibility() {
        let features = mermaid_features(true);
        let document = parse_markdown_with(&format!("```mermaid\n{FLOWCHART}\n```"), &features);
        let preview = render_document_with(&document, &features);
        let element = preview.elements().next().expect("mermaid element");
        assert_eq!(element.display, PreviewElementDisplay::BlockCentered);
        assert_eq!(element.capability_id, "mermaid");
        assert!(element.accessible_source.contains("Mermaid diagram"));
        assert!(element.accessible_source.contains("flowchart"));
        assert!(
            element
                .fallback_text
                .contains("Diagram could not be rendered")
        );
        assert!(matches!(element.kind, PreviewElementKind::Svg(_)));
        assert!(
            !preview
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::CodeBlock))
        );
    }

    #[test]
    fn disabled_or_other_language_blocks_stay_code_blocks() {
        let features = mermaid_features(false);
        let document = parse_markdown_with(&format!("```mermaid\n{FLOWCHART}\n```"), &features);
        let preview = render_document_with(&document, &features);
        assert_eq!(preview.elements().count(), 0);
        assert!(
            preview
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::CodeBlock))
        );

        let enabled = mermaid_features(true);
        for block in [
            code_block(Some("javascript"), "console.log(1)"),
            code_block(Some("text"), "plain"),
            code_block(None, "no language"),
        ] {
            let document = crate::markdown::Document {
                blocks: vec![block],
            };
            let preview = render_document_with(&document, &enabled);
            assert_eq!(preview.elements().count(), 0);
            assert!(
                preview
                    .runs()
                    .any(|run| run.tags.contains(&PreviewTag::CodeBlock))
            );
        }
    }

    #[test]
    fn malformed_mermaid_emits_literal_fallback_while_rest_renders() {
        let features = mermaid_features(true);
        let body = "# Title\n\n```mermaid\nnotADiagram\nA --> B\n```\n\nAfter paragraph";
        let document = parse_markdown_with(body, &features);
        let preview = render_document_with(&document, &features);
        let element = preview.elements().next().expect("fallback element");
        assert_eq!(element.kind, PreviewElementKind::Unsupported);
        assert!(element.fallback_text.contains("notADiagram"));
        assert_eq!(
            element.fallback_text,
            mermaid_fallback_text("notADiagram\nA --> B\n")
        );
        assert!(preview.runs().any(|run| run.text == "Title"));
        assert!(preview.runs().any(|run| run.text == "After paragraph"));
    }

    #[test]
    fn capability_returns_none_for_non_mermaid_blocks_and_disabled_registry() {
        let context = PreviewContext::default();
        assert!(
            MermaidCapability
                .preview_block(&code_block(Some("mermaid"), FLOWCHART), &context)
                .is_some()
        );
        assert!(
            MermaidCapability
                .preview_block(&code_block(Some("rust"), "fn main() {}"), &context)
                .is_none()
        );
        let disabled = mermaid_features(false);
        assert!(
            disabled
                .preview_block(&code_block(Some("mermaid"), FLOWCHART), &context)
                .is_none()
        );
    }

    #[test]
    fn cache_reuses_hits_errors_and_separates_palette_font_and_scale() {
        let renderer = CountingMermaidRenderer::new();
        let mut cache = MermaidCache::new(2);
        let palette = MermaidPalette::new("#000000", "#ffffff", false, "Cantarell");
        let key = MermaidCacheKey::new(FLOWCHART, palette.clone(), 1.0);
        assert!(cache.get_or_render(&renderer, key.clone()).is_ok());
        assert!(cache.get_or_render(&renderer, key).is_ok());
        assert_eq!(renderer.calls(), 1);

        let bad = MermaidCacheKey::new("bad", palette.clone(), 1.0);
        assert!(cache.get_or_render(&renderer, bad.clone()).is_err());
        assert!(cache.get_or_render(&renderer, bad).is_err());
        assert_eq!(renderer.calls(), 2);

        let edited = MermaidCacheKey::new("flowchart LR\nA-->C", palette, 1.0);
        assert!(cache.get_or_render(&renderer, edited).is_ok());
        assert_eq!(renderer.calls(), 3);

        let dark = MermaidCacheKey::new(
            "flowchart LR\nA-->C",
            MermaidPalette::new("#ffffff", "#1d1d1d", false, "Cantarell"),
            1.0,
        );
        assert!(cache.get_or_render(&renderer, dark).is_ok());
        assert_eq!(renderer.calls(), 4);

        let scaled = MermaidCacheKey::new(
            "flowchart LR\nA-->C",
            MermaidPalette::new("#ffffff", "#1d1d1d", false, "Cantarell"),
            2.0,
        );
        assert_eq!(scaled.scale(), 2.0);
        assert!(cache.get_or_render(&renderer, scaled).is_ok());
        assert_eq!(renderer.calls(), 5);

        let refonted = MermaidCacheKey::new(
            "flowchart LR\nA-->C",
            MermaidPalette::new("#ffffff", "#1d1d1d", false, "Fira Sans"),
            2.0,
        );
        assert!(cache.get_or_render(&renderer, refonted).is_ok());
        assert_eq!(renderer.calls(), 6);
        assert_eq!(cache.len(), 2);
    }

    #[test]
    fn context_font_family_and_high_contrast_flow_into_mermaid_palette() {
        let context = PreviewContext {
            foreground_color: "#f6f6f6".to_owned(),
            background_color: "#1d1d1d".to_owned(),
            high_contrast: true,
            scale: 2.0,
            body_font_size: 20.0,
            font_family: "Fira Sans".to_owned(),
        };
        let palette = MermaidPalette::from_context(&context);
        assert_eq!(palette.font_family, "Fira Sans");
        assert_eq!(palette.foreground, "#f6f6f6");
        assert_eq!(palette.background, "#1d1d1d");
        assert!(palette.high_contrast);
    }

    #[test]
    fn preview_items_keep_block_element_ordering() {
        let features = mermaid_features(true);
        let document = parse_markdown_with(
            &format!("Before\n\n```mermaid\n{FLOWCHART}\n```\n\nAfter"),
            &features,
        );
        let preview = render_document_with(&document, &features);
        let kinds: Vec<&str> = preview
            .items
            .iter()
            .map(|item| match item {
                PreviewContent::Run(_) => "run",
                PreviewContent::Element(_) => "element",
            })
            .collect();
        assert!(kinds.contains(&"element"));
        assert_eq!(kinds.iter().filter(|kind| **kind == "element").count(), 1);
    }
}
