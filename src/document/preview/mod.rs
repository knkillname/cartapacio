//! Rendering parsed Markdown into styled preview runs and extension elements.
//!
//! The preview model converts a [`Document`] from
//! [`crate::document::markdown`] into an ordered sequence of text runs and declarative
//! preview elements carrying semantic tags, fallback content, and heading
//! metadata with character offsets. The GTK preview view maps text tags to
//! `GtkTextTag` styling and renders supported elements or their fallback text,
//! keeping the on-screen appearance independent from the parser and from the
//! link-rewrite source-range bookkeeping.

use crate::capabilities::FeatureSet;
use crate::document::markdown::{Block, Document, Inline, ListItem, inline_text};
use crate::document::syntax::highlight;
use crate::theme::SyntaxRole;

/// Presentation state supplied for one link destination while rendering.
///
/// The document layer stays independent from notebook storage: callers adapt
/// link classification into this UI-independent state, and preview tags carry
/// it to the GTK adapter for styling and tooltips.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum LinkState {
    /// Existing page, existing asset, or valid external destination.
    #[default]
    Available,
    /// Unresolved, missing, escaping, ignored, or otherwise broken destination.
    Broken {
        /// Short accessible description shown in tooltips for the broken state.
        description: String,
    },
}

impl LinkState {
    /// Builds a broken state with an accessible description.
    #[must_use]
    pub fn broken(description: impl Into<String>) -> Self {
        Self::Broken {
            description: description.into(),
        }
    }

    /// Reports whether this link should use broken-link presentation.
    #[must_use]
    pub const fn is_broken(&self) -> bool {
        matches!(self, Self::Broken { .. })
    }

    /// Returns the accessible broken-state description when present.
    #[must_use]
    pub fn description(&self) -> Option<&str> {
        match self {
            Self::Available => None,
            Self::Broken { description } => Some(description),
        }
    }
}

/// Supplies link presentation states to preview rendering without coupling it
/// to notebook filesystem classification.
pub trait LinkStateProvider {
    /// Returns the presentation state for one Markdown link destination.
    fn link_state(&self, destination: &str) -> LinkState;
}

/// Default provider treating every destination as available.
pub struct AvailableLinks;

impl LinkStateProvider for AvailableLinks {
    fn link_state(&self, _destination: &str) -> LinkState {
        LinkState::Available
    }
}

impl<F> LinkStateProvider for F
where
    F: Fn(&str) -> LinkState,
{
    fn link_state(&self, destination: &str) -> LinkState {
        self(destination)
    }
}

/// Semantic style attached to a preview text run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviewTag {
    /// Heading with a level from 1 through 6.
    Heading(u8),
    /// Emphasized text style.
    Emphasis,
    /// Strongly emphasized text style.
    Strong,
    /// Inline code style.
    CodeSpan,
    /// Block-level code style.
    CodeBlock,
    /// Block quote nesting depth, starting at 1.
    BlockQuote(usize),
    /// List item marker style.
    ListMarker,
    /// List nesting depth, starting at 0.
    ListDepth(usize),
    /// Link styling carrying destination, optional title, and presentation state.
    Link {
        /// Link destination used to activate the link on click or Return.
        destination: String,
        /// Optional link title.
        title: Option<String>,
        /// Presentation state resolved before rendering.
        state: LinkState,
    },
    /// Task-list marker with its checked state.
    TaskMarker(bool),
    /// Syntax-highlighted code token role.
    Syntax(SyntaxRole),
    /// Thematic break style.
    ThematicBreak,
}

/// Contiguous text with the semantic tags that apply to it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreviewRun {
    /// Text content of the run.
    pub text: String,
    /// Tags that apply to the entire run.
    pub tags: Vec<PreviewTag>,
}

/// Theme, typography, and scale inputs supplied when accepting declarative preview elements.
#[derive(Debug, Clone, PartialEq)]
pub struct PreviewContext {
    /// Active foreground color in `#rrggbb` form.
    pub foreground_color: String,
    /// Active page background color in `#rrggbb` form.
    pub background_color: String,
    /// Whether the active theme uses high contrast.
    pub high_contrast: bool,
    /// Device scale factor for rasterization-sensitive capabilities.
    pub scale: f64,
    /// Effective Read-view body font size in logical pixels.
    pub body_font_size: f64,
    /// Active system UI font family for diagram labels.
    pub font_family: String,
}

impl Default for PreviewContext {
    fn default() -> Self {
        Self {
            foreground_color: "#000000".to_owned(),
            background_color: "#ffffff".to_owned(),
            high_contrast: false,
            scale: 1.0,
            body_font_size: crate::theme::DEFAULT_BODY_FONT_SIZE,
            font_family: "Sans".to_owned(),
        }
    }
}

/// Layout placement of a declarative preview element.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PreviewElementDisplay {
    /// Flows within the surrounding paragraph text.
    Inline,
    /// Occupies its own block between surrounding blocks.
    Block,
    /// Occupies its own block centered within the content area.
    BlockCentered,
}

/// Scalable SVG payload carried by a preview element.
#[derive(Debug, Clone, PartialEq)]
pub struct SvgElement {
    /// SVG markup with colors already adapted to the active theme.
    pub svg: String,
    /// Intrinsic SVG width in logical pixels.
    pub width: f64,
    /// Intrinsic SVG height in logical pixels.
    pub height: f64,
    /// Distance in logical pixels from the SVG bottom edge to the text baseline.
    pub baseline_offset: f64,
}

/// Supported payload of a declarative preview element.
#[derive(Debug, Clone, PartialEq)]
pub enum PreviewElementKind {
    /// The current renderer cannot display this element and shows its fallback.
    Unsupported,
    /// Scalable vector content rasterized by the shared SVG helper.
    Svg(SvgElement),
    /// Relative image asset resolved and loaded safely by the GTK Read view.
    ImageAsset {
        /// Destination exactly as written in the Markdown image syntax.
        destination: String,
        /// Plain-text alt label.
        alt: String,
        /// Optional image title.
        title: Option<String>,
    },
}

/// Declarative non-text element contributed by an active capability.
#[derive(Debug, Clone, PartialEq)]
pub struct PreviewElement {
    /// Identifier of the capability that produced this element.
    pub capability_id: String,
    /// Accessible name or source text describing the element.
    pub accessible_source: String,
    /// Literal fallback text shown when the element cannot be rendered.
    pub fallback_text: String,
    /// Whether the element is inline or block-level.
    pub display: PreviewElementDisplay,
    /// Declarative content payload.
    pub kind: PreviewElementKind,
}

/// Ordered preview content item: styled text or a declarative element.
#[derive(Debug, Clone, PartialEq)]
pub enum PreviewContent {
    /// Styled text run.
    Run(PreviewRun),
    /// Declarative embedded element with fallback content.
    Element(PreviewElement),
}

/// Metadata for one rendered heading used by document navigation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreviewHeading {
    /// Zero-based heading ordinal in document order.
    pub ordinal: usize,
    /// Heading level from 1 through 6.
    pub level: u8,
    /// Plain-text heading label with surrounding whitespace trimmed.
    pub text: String,
    /// Unicode scalar character offset where the heading starts in the preview text.
    pub char_offset: usize,
}

/// Rendered preview representation of a Markdown document.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct PreviewDocument {
    /// Ordered styled runs and declarative elements.
    pub items: Vec<PreviewContent>,
    /// Heading metadata in document order.
    pub headings: Vec<PreviewHeading>,
}

impl PreviewDocument {
    /// Concatenates all rendered text, including fallback text for elements.
    #[must_use]
    pub fn text(&self) -> String {
        let mut output = String::new();
        for item in &self.items {
            match item {
                PreviewContent::Run(run) => output.push_str(&run.text),
                PreviewContent::Element(element) => output.push_str(&element.fallback_text),
            }
        }
        output
    }

    /// Iterates styled text runs in order.
    pub fn runs(&self) -> impl Iterator<Item = &PreviewRun> {
        self.items.iter().filter_map(|item| match item {
            PreviewContent::Run(run) => Some(run),
            PreviewContent::Element(_) => None,
        })
    }

    /// Iterates declarative elements in order.
    pub fn elements(&self) -> impl Iterator<Item = &PreviewElement> {
        self.items.iter().filter_map(|item| match item {
            PreviewContent::Element(element) => Some(element),
            PreviewContent::Run(_) => None,
        })
    }

    /// Returns the character length of one item's rendered text.
    #[must_use]
    pub fn item_char_len(item: &PreviewContent) -> usize {
        match item {
            PreviewContent::Run(run) => run.text.chars().count(),
            PreviewContent::Element(element) => element.fallback_text.chars().count(),
        }
    }
}

/// Renders a parsed Markdown document with the strict baseline only.
#[must_use]
pub fn render_document(document: &Document) -> PreviewDocument {
    render_document_with_context(document, &FeatureSet::empty(), &PreviewContext::default())
}

/// Renders a parsed Markdown document using default preview context values.
#[must_use]
pub fn render_document_with(document: &Document, features: &FeatureSet) -> PreviewDocument {
    render_document_with_context(document, features, &PreviewContext::default())
}

/// Renders a parsed Markdown document with active capabilities and theme context.
#[must_use]
pub fn render_document_with_context(
    document: &Document,
    features: &FeatureSet,
    context: &PreviewContext,
) -> PreviewDocument {
    render_document_with_links(document, features, context, &AvailableLinks)
}

/// Renders a parsed Markdown document with resolved link presentation states.
///
/// The provider adapts notebook link classification into [`LinkState`] values,
/// so preview rendering stays independent from notebook storage. Available and
/// broken links keep the same text runs but carry distinct presentation state
/// on [`PreviewTag::Link`] for styling, tooltips, and activation.
///
/// # Examples
///
/// ```
/// use cartapacio::capabilities::FeatureSet;
/// use cartapacio::document::markdown::parse_markdown;
/// use cartapacio::document::preview::{
///     LinkState, PreviewTag, PreviewContext, render_document_with_links,
/// };
///
/// let document = parse_markdown("[Missing](missing.md) and [Web](https://example.com)");
/// let preview = render_document_with_links(
///     &document,
///     &FeatureSet::empty(),
///     &PreviewContext::default(),
///     &|destination: &str| {
///         if destination.ends_with(".md") {
///             LinkState::broken("Missing page")
///         } else {
///             LinkState::Available
///         }
///     },
/// );
/// assert!(preview.runs().any(|run| run.tags.iter().any(|tag| matches!(
///     tag,
///     PreviewTag::Link { destination, state, .. }
///         if destination == "missing.md" && state.is_broken()
/// ))));
/// ```
#[must_use]
pub fn render_document_with_links(
    document: &Document,
    features: &FeatureSet,
    context: &PreviewContext,
    links: &dyn LinkStateProvider,
) -> PreviewDocument {
    let mut renderer = Renderer {
        features,
        context,
        links,
        items: Vec::new(),
        headings: Vec::new(),
        char_offset: 0,
    };
    render_blocks(&document.blocks, &[], 0, 0, &mut renderer);
    PreviewDocument {
        items: renderer.items,
        headings: renderer.headings,
    }
}

/// Accumulates preview items and heading offsets while walking parsed blocks.
struct Renderer<'a> {
    features: &'a FeatureSet,
    context: &'a PreviewContext,
    links: &'a dyn LinkStateProvider,
    items: Vec<PreviewContent>,
    headings: Vec<PreviewHeading>,
    char_offset: usize,
}

impl Renderer<'_> {
    /// Appends a text run with copied tags, ignoring empty text.
    fn push(&mut self, text: &str, tags: &[PreviewTag]) {
        if text.is_empty() {
            return;
        }
        self.char_offset += text.chars().count();
        self.items.push(PreviewContent::Run(PreviewRun {
            text: text.to_owned(),
            tags: tags.to_vec(),
        }));
    }

    /// Appends a declarative element and accounts for its fallback text length.
    fn push_element(&mut self, element: PreviewElement) {
        self.char_offset += element.fallback_text.chars().count();
        self.items.push(PreviewContent::Element(element));
    }
}

/// Renders sibling blocks separated by a single newline.
fn render_blocks(
    blocks: &[Block],
    tags: &[PreviewTag],
    list_depth: usize,
    quote_depth: usize,
    renderer: &mut Renderer<'_>,
) {
    for (index, block) in blocks.iter().enumerate() {
        if index > 0 {
            renderer.push("\n", tags);
        }
        render_block(block, tags, list_depth, quote_depth, renderer);
    }
}

/// Renders one block, extending inherited tags with block-specific tags.
fn render_block(
    block: &Block,
    tags: &[PreviewTag],
    list_depth: usize,
    quote_depth: usize,
    renderer: &mut Renderer<'_>,
) {
    if let Some(element) = renderer.features.preview_block(block, renderer.context) {
        renderer.push_element(element);
        return;
    }
    match block {
        Block::Heading { level, spans } => {
            let offset = renderer.char_offset;
            let ordinal = renderer.headings.len();
            renderer.headings.push(PreviewHeading {
                ordinal,
                level: *level,
                text: inline_text(spans),
                char_offset: offset,
            });
            let mut heading_tags = tags.to_vec();
            heading_tags.push(PreviewTag::Heading(*level));
            render_inlines(spans, &heading_tags, renderer);
            renderer.push("\n", tags);
        }
        Block::Paragraph(spans) => {
            render_inlines(spans, tags, renderer);
            renderer.push("\n", tags);
        }
        Block::List {
            ordered,
            start,
            items,
        } => render_list(
            *ordered,
            *start,
            items,
            tags,
            list_depth,
            quote_depth,
            renderer,
        ),
        Block::CodeBlock { language, text } => {
            let mut code_tags = tags.to_vec();
            code_tags.push(PreviewTag::CodeBlock);
            let spans = highlight(language.as_deref(), text);
            let mut cursor = 0;
            for span in spans {
                if span.start > cursor {
                    renderer.push(&text[cursor..span.start], &code_tags);
                }
                let mut token_tags = code_tags.clone();
                token_tags.push(PreviewTag::Syntax(span.role));
                renderer.push(&text[span.start..span.end], &token_tags);
                cursor = span.end;
            }
            if cursor < text.len() {
                renderer.push(&text[cursor..], &code_tags);
            }
            if text.is_empty() || !text.ends_with('\n') {
                renderer.push("\n", &code_tags);
            }
        }
        Block::BlockQuote(blocks) => {
            let mut quote_tags = tags.to_vec();
            quote_tags.push(PreviewTag::BlockQuote(quote_depth + 1));
            render_blocks(blocks, &quote_tags, list_depth, quote_depth + 1, renderer);
        }
        Block::ThematicBreak => {
            let mut break_tags = tags.to_vec();
            break_tags.push(PreviewTag::ThematicBreak);
            renderer.push("────────", &break_tags);
            renderer.push("\n", tags);
        }
        Block::Html(html) => {
            renderer.push(html, tags);
            if !html.ends_with('\n') {
                renderer.push("\n", tags);
            }
        }
    }
}

/// Renders list items with markers and depth-tagged content.
///
/// Ordered markers start at the explicit list start (or 1) and advance per
/// item; nested lists inherit the parent's quote tags while increasing list
/// depth so indentation accumulates in the GTK tag margins.
fn render_list(
    ordered: bool,
    start: Option<u64>,
    items: &[ListItem],
    tags: &[PreviewTag],
    list_depth: usize,
    quote_depth: usize,
    renderer: &mut Renderer<'_>,
) {
    for (index, item) in items.iter().enumerate() {
        let marker = if ordered {
            let number = start.unwrap_or(1) + u64::try_from(index).unwrap_or(0);
            format!("{number}. ")
        } else {
            "• ".to_owned()
        };
        let mut marker_tags = tags.to_vec();
        marker_tags.push(PreviewTag::ListDepth(list_depth));
        marker_tags.push(PreviewTag::ListMarker);
        renderer.push(&marker, &marker_tags);
        let mut span_tags = tags.to_vec();
        span_tags.push(PreviewTag::ListDepth(list_depth));
        for (block_index, child) in item.blocks.iter().enumerate() {
            match child {
                Block::Paragraph(spans) => {
                    render_inlines(spans, &span_tags, renderer);
                    renderer.push("\n", tags);
                }
                Block::List { .. } => {
                    if block_index == 0 {
                        renderer.push("\n", tags);
                    }
                    render_block(child, tags, list_depth + 1, quote_depth, renderer);
                }
                _ => {
                    render_block(child, tags, list_depth + 1, quote_depth, renderer);
                }
            }
        }
    }
}

/// Renders inline nodes in order, nesting style tags for emphasis, links, and code.
fn render_inlines(inlines: &[Inline], tags: &[PreviewTag], renderer: &mut Renderer<'_>) {
    for inline in inlines {
        if let Some(element) = renderer.features.preview_inline(inline, renderer.context) {
            renderer.push_element(element);
            continue;
        }
        match inline {
            Inline::Text(text) => renderer.push(text, tags),
            Inline::Code(code) => {
                let mut code_tags = tags.to_vec();
                code_tags.push(PreviewTag::CodeSpan);
                renderer.push(code, &code_tags);
            }
            Inline::Emphasis(children) => {
                let mut emphasis_tags = tags.to_vec();
                emphasis_tags.push(PreviewTag::Emphasis);
                render_inlines(children, &emphasis_tags, renderer);
            }
            Inline::Strong(children) => {
                let mut strong_tags = tags.to_vec();
                strong_tags.push(PreviewTag::Strong);
                render_inlines(children, &strong_tags, renderer);
            }
            Inline::Link {
                label,
                destination,
                title,
                ..
            } => {
                let mut link_tags = tags.to_vec();
                link_tags.push(PreviewTag::Link {
                    destination: destination.clone(),
                    title: title.clone(),
                    state: renderer.links.link_state(destination),
                });
                render_inlines(label, &link_tags, renderer);
            }
            Inline::Image {
                alt,
                destination,
                title,
                ..
            } => {
                let alt_text = inline_text(alt);
                let accessible = if alt_text.trim().is_empty() {
                    destination.clone()
                } else {
                    alt_text.clone()
                };
                renderer.push_element(PreviewElement {
                    capability_id: "image".to_owned(),
                    accessible_source: accessible.clone(),
                    fallback_text: accessible,
                    display: PreviewElementDisplay::Inline,
                    kind: PreviewElementKind::ImageAsset {
                        destination: destination.clone(),
                        alt: alt_text,
                        title: title.clone(),
                    },
                });
            }
            Inline::TaskMarker(checked) => {
                let mut task_tags = tags.to_vec();
                task_tags.push(PreviewTag::TaskMarker(*checked));
                renderer.push(if *checked { "☑ " } else { "☒ " }, &task_tags);
            }
            Inline::Math { tex, display } => {
                let source = if *display {
                    format!("$${tex}$$")
                } else {
                    format!("${tex}$")
                };
                renderer.push(&source, tags);
            }
            Inline::SoftBreak | Inline::HardBreak => renderer.push("\n", tags),
            Inline::Html(html) => renderer.push(html, tags),
        }
    }
}

#[cfg(test)]
mod tests;
