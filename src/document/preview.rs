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
    /// Link styling carrying destination and optional title metadata.
    Link {
        /// Link destination used to activate the link on click or Return.
        destination: String,
        /// Optional link title.
        title: Option<String>,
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
    let mut renderer = Renderer {
        features,
        context,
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
                });
                render_inlines(label, &link_tags, renderer);
            }
            Inline::Image {
                alt,
                destination,
                title,
            } => {
                let mut link_tags = tags.to_vec();
                link_tags.push(PreviewTag::Link {
                    destination: destination.clone(),
                    title: title.clone(),
                });
                render_inlines(alt, &link_tags, renderer);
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
mod tests {
    use super::{
        PreviewContent, PreviewContext, PreviewDocument, PreviewElement, PreviewElementDisplay,
        PreviewElementKind, PreviewHeading, PreviewRun, PreviewTag, render_document,
        render_document_with,
    };
    use crate::capabilities::{FeatureSet, RequestedPreferences};
    use crate::document::markdown::parse_markdown;
    use crate::theme::SyntaxRole;

    fn preview(markdown: &str) -> PreviewDocument {
        render_document(&parse_markdown(markdown))
    }

    fn find_run<'a>(document: &'a PreviewDocument, text: &str) -> &'a PreviewRun {
        document
            .runs()
            .find(|run| run.text == text)
            .unwrap_or_else(|| panic!("missing run {text:?} in {:?}", document.items))
    }

    #[test]
    fn headings_paragraphs_and_inline_styles_have_runs_and_tags() {
        let document = preview("# Title\n\nHello *world* **bold** and `code`");
        assert_eq!(document.text(), "Title\n\nHello world bold and code\n");
        assert_eq!(
            find_run(&document, "Title"),
            &PreviewRun {
                text: "Title".to_owned(),
                tags: vec![PreviewTag::Heading(1)],
            }
        );
        assert!(
            find_run(&document, "world")
                .tags
                .contains(&PreviewTag::Emphasis)
        );
        assert!(
            find_run(&document, "bold")
                .tags
                .contains(&PreviewTag::Strong)
        );
        assert!(
            find_run(&document, "code")
                .tags
                .contains(&PreviewTag::CodeSpan)
        );
        assert_eq!(find_run(&document, "Hello ").tags, Vec::new());
    }

    #[test]
    fn lists_render_markers_and_depth_tags() {
        let document = preview("- one\n  - nested\n- two\n\n3. three");
        assert!(document.text().contains("• one\n"));
        assert!(document.text().contains("• nested\n"));
        assert!(document.text().contains("• two\n"));
        assert!(document.text().contains("3. three\n"));
        assert!(
            document
                .runs()
                .any(|run| run.text == "• " && run.tags.contains(&PreviewTag::ListMarker))
        );
        assert!(
            document.runs().any(|run| {
                run.text == "nested" && run.tags.contains(&PreviewTag::ListDepth(1))
            })
        );
    }

    #[test]
    fn blockquotes_and_code_blocks_carry_structure_tags() {
        let document = preview("> quoted\n\n```rust\nfn main() {}\n```\n\n---");
        assert!(
            find_run(&document, "quoted")
                .tags
                .contains(&PreviewTag::BlockQuote(1))
        );
        let code: String = document
            .runs()
            .filter(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .map(|run| run.text.as_str())
            .collect();
        assert_eq!(code, "fn main() {}\n");
        assert!(
            document
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::Syntax(SyntaxRole::Keyword)))
        );
        assert!(
            document
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::Syntax(SyntaxRole::Function)))
        );
        assert!(document.text().contains("────────"));
        assert!(
            document
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::ThematicBreak))
        );
    }

    #[test]
    fn untagged_unknown_and_indented_code_falls_back_to_plain_code_runs() {
        let document =
            preview("```\nplain text\n```\n\n```unknown\nmystery\n```\n\n    indented\n");
        assert_eq!(document.text(), "plain text\n\nmystery\n\nindented\n");
        let code_runs: Vec<&PreviewRun> = document
            .runs()
            .filter(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .collect();
        assert_eq!(code_runs.len(), 3);
        assert!(document.runs().all(|run| {
            !run.tags
                .iter()
                .any(|tag| matches!(tag, PreviewTag::Syntax(_)))
        }));
        assert_eq!(
            code_runs
                .iter()
                .map(|run| run.text.as_str())
                .collect::<String>(),
            "plain text\nmystery\nindented\n"
        );
    }

    #[test]
    fn highlighted_code_preserves_text_and_neighboring_heading_offsets() {
        let code = "fn main() {\n    let x = 42; // ok\n}\n";
        let document = preview(&format!(
            "# Café\n\nSee [docs](guide.md) and é $x$.\n\n- [ ] Pending\n\n```rust\n{code}```\n\n## After\n"
        ));
        let expected = "Café\n\nSee docs and é $x$.\n\n• ☒ Pending\n\nfn main() {\n    let x = 42; // ok\n}\n\nAfter\n";
        assert_eq!(document.text(), expected);
        let prefix = "Café\n\nSee docs and é $x$.\n\n• ☒ Pending\n\nfn main() {\n    let x = 42; // ok\n}\n\n";
        assert_eq!(document.headings.len(), 2);
        assert_eq!(document.headings[0].text, "Café");
        assert_eq!(document.headings[0].char_offset, 0);
        assert_eq!(document.headings[1].text, "After");
        assert_eq!(document.headings[1].char_offset, prefix.chars().count());
        let rendered_code: String = document
            .runs()
            .filter(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .map(|run| run.text.as_str())
            .collect();
        assert_eq!(rendered_code, code);
        assert!(
            document
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::Syntax(SyntaxRole::Keyword)))
        );
        assert!(
            document
                .runs()
                .any(|run| run.tags.contains(&PreviewTag::TaskMarker(false)))
        );
        assert!(
            document
                .runs()
                .any(|run| run.tags.iter().any(|tag| matches!(
                    tag,
                    PreviewTag::Link { destination, .. } if destination == "guide.md"
                )))
        );
    }

    #[test]
    fn links_keep_destination_and_plain_words_have_no_link_tag() {
        let document =
            preview("[Home](notes/home.md \"Home\") and SomePageName https://example.com");
        assert_eq!(
            find_run(&document, "Home"),
            &PreviewRun {
                text: "Home".to_owned(),
                tags: vec![PreviewTag::Link {
                    destination: "notes/home.md".to_owned(),
                    title: Some("Home".to_owned()),
                }],
            }
        );
        let plain = find_run(&document, " and SomePageName https://example.com");
        assert!(
            plain
                .tags
                .iter()
                .all(|tag| !matches!(tag, PreviewTag::Link { .. }))
        );
        assert_eq!(
            document.text(),
            "Home and SomePageName https://example.com\n"
        );
    }

    #[test]
    fn nested_inline_styles_combine_tags() {
        let document = preview("**bold *and emphasized***");
        assert!(document.runs().any(|run| {
            run.text == "and emphasized"
                && run.tags.contains(&PreviewTag::Strong)
                && run.tags.contains(&PreviewTag::Emphasis)
        }));
    }

    #[test]
    fn task_markers_render_distinct_checkbox_shapes() {
        let document = preview("- [ ] Pending\n- [x] Done\n\n```md\n- [ ] Example\n```");
        assert!(document.text().contains("☒ Pending\n"));
        assert!(document.text().contains("☑ Done\n"));
        assert!(document.runs().any(|run| {
            run.text == "☒ " && run.tags.contains(&PreviewTag::TaskMarker(false))
        }));
        assert!(
            document.runs().any(|run| {
                run.text == "☑ " && run.tags.contains(&PreviewTag::TaskMarker(true))
            })
        );
        let examples = document
            .runs()
            .filter(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .map(|run| run.text.as_str())
            .collect::<String>();
        assert_eq!(examples, "- [ ] Example\n");
    }

    #[test]
    fn heading_metadata_tracks_unicode_character_offsets_and_duplicates() {
        let document = preview("αβγ\n\n# Café\n\nBody é\n\n## Café");
        let rendered = document.text();
        let occurrences: Vec<usize> = rendered
            .match_indices("Café")
            .map(|(byte_index, _)| rendered[..byte_index].chars().count())
            .collect();
        assert_eq!(occurrences.len(), 2);
        assert_eq!(
            document.headings,
            vec![
                PreviewHeading {
                    ordinal: 0,
                    level: 1,
                    text: "Café".to_owned(),
                    char_offset: occurrences[0],
                },
                PreviewHeading {
                    ordinal: 1,
                    level: 2,
                    text: "Café".to_owned(),
                    char_offset: occurrences[1],
                },
            ]
        );
        assert_ne!(
            document.headings[0].char_offset,
            document.headings[1].char_offset
        );
    }

    #[test]
    fn extension_elements_keep_order_and_fallback_text() {
        let document = PreviewDocument {
            items: vec![
                PreviewContent::Run(PreviewRun {
                    text: "Before ".to_owned(),
                    tags: Vec::new(),
                }),
                PreviewContent::Element(PreviewElement {
                    capability_id: "sample".to_owned(),
                    accessible_source: "Sample source".to_owned(),
                    fallback_text: "[fallback]".to_owned(),
                    display: PreviewElementDisplay::Inline,
                    kind: PreviewElementKind::Unsupported,
                }),
                PreviewContent::Run(PreviewRun {
                    text: " after".to_owned(),
                    tags: Vec::new(),
                }),
            ],
            headings: Vec::new(),
        };
        assert_eq!(document.text(), "Before [fallback] after");
        assert_eq!(document.elements().count(), 1);
        let lengths: Vec<usize> = document
            .items
            .iter()
            .map(PreviewDocument::item_char_len)
            .collect();
        assert_eq!(lengths, vec![7, 10, 6]);
    }

    #[test]
    fn toc_capability_keeps_strict_preview_output() {
        let markdown = "# Heading\n\nWith **bold** text";
        let mut requested = RequestedPreferences::default();
        assert!(requested.set_requested("toc", true));
        let features = FeatureSet::from_requested(&requested);
        let document = parse_markdown(markdown);
        assert_eq!(
            render_document_with(&document, &features),
            render_document(&document)
        );
    }

    #[test]
    fn preview_context_defaults_include_typography_tokens() {
        let context = PreviewContext::default();
        assert_eq!(context.body_font_size, crate::theme::DEFAULT_BODY_FONT_SIZE);
        assert_eq!(context.font_family, "Sans");
        assert_eq!(context.foreground_color, "#000000");
        assert_eq!(context.background_color, "#ffffff");
    }

    #[test]
    fn empty_document_renders_no_runs() {
        assert_eq!(preview(""), PreviewDocument::default());
    }
}
