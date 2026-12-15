//! Rendering parsed Markdown into styled preview runs.
//!
//! The preview model converts a [`Document`] from
//! [`crate::markdown`] into flat text runs carrying semantic preview tags.
//! The GTK preview view maps those tags to `GtkTextTag` styling, keeping the
//! on-screen appearance independent from the parser and from the link-rewrite
//! source-range bookkeeping.

use crate::markdown::{Block, Document, Inline, ListItem};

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

/// Rendered preview representation of a Markdown document.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PreviewDocument {
    /// Styled text runs in reading order.
    pub runs: Vec<PreviewRun>,
}

impl PreviewDocument {
    /// Concatenates all run text into a single string.
    #[must_use]
    pub fn text(&self) -> String {
        self.runs.iter().map(|run| run.text.as_str()).collect()
    }
}

/// Renders a parsed Markdown document into styled preview runs.
#[must_use]
pub fn render_document(document: &Document) -> PreviewDocument {
    let mut renderer = Renderer::default();
    render_blocks(&document.blocks, &[], 0, 0, &mut renderer);
    PreviewDocument {
        runs: renderer.runs,
    }
}

/// Accumulates styled preview runs while walking parsed blocks.
#[derive(Default)]
struct Renderer {
    runs: Vec<PreviewRun>,
}

impl Renderer {
    /// Appends a run with copied tags, ignoring empty text.
    fn push(&mut self, text: &str, tags: &[PreviewTag]) {
        if text.is_empty() {
            return;
        }
        self.runs.push(PreviewRun {
            text: text.to_owned(),
            tags: tags.to_vec(),
        });
    }
}

/// Renders sibling blocks separated by a single newline.
fn render_blocks(
    blocks: &[Block],
    tags: &[PreviewTag],
    list_depth: usize,
    quote_depth: usize,
    renderer: &mut Renderer,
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
    renderer: &mut Renderer,
) {
    match block {
        Block::Heading { level, spans } => {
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
        Block::CodeBlock { text, .. } => {
            let mut code_tags = tags.to_vec();
            code_tags.push(PreviewTag::CodeBlock);
            renderer.push(text, &code_tags);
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
    renderer: &mut Renderer,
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
fn render_inlines(inlines: &[Inline], tags: &[PreviewTag], renderer: &mut Renderer) {
    for inline in inlines {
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
                renderer.push(if *checked { "☑ " } else { "☐ " }, tags);
            }
            Inline::SoftBreak | Inline::HardBreak => renderer.push("\n", tags),
            Inline::Html(html) => renderer.push(html, tags),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{PreviewDocument, PreviewRun, PreviewTag, render_document};
    use crate::markdown::parse_markdown;

    fn preview(markdown: &str) -> PreviewDocument {
        render_document(&parse_markdown(markdown))
    }

    fn find_run<'a>(document: &'a PreviewDocument, text: &str) -> &'a PreviewRun {
        document
            .runs
            .iter()
            .find(|run| run.text == text)
            .unwrap_or_else(|| panic!("missing run {text:?} in {:?}", document.runs))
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
                .runs
                .iter()
                .any(|run| run.text == "• " && run.tags.contains(&PreviewTag::ListMarker))
        );
        assert!(
            document.runs.iter().any(|run| {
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
        let code = document
            .runs
            .iter()
            .find(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .expect("code block run");
        assert_eq!(code.text, "fn main() {}\n");
        assert!(document.text().contains("────────"));
        assert!(
            document
                .runs
                .iter()
                .any(|run| run.tags.contains(&PreviewTag::ThematicBreak))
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
        assert!(document.runs.iter().any(|run| {
            run.text == "and emphasized"
                && run.tags.contains(&PreviewTag::Strong)
                && run.tags.contains(&PreviewTag::Emphasis)
        }));
    }

    #[test]
    fn task_markers_render_distinct_checkbox_shapes() {
        let document = preview("- [ ] Pending\n- [x] Done\n\n```md\n- [ ] Example\n```");
        assert!(document.text().contains("☐ Pending\n"));
        assert!(document.text().contains("☑ Done\n"));
        let examples = document
            .runs
            .iter()
            .filter(|run| run.tags.contains(&PreviewTag::CodeBlock))
            .map(|run| run.text.as_str())
            .collect::<String>();
        assert_eq!(examples, "- [ ] Example\n");
    }

    #[test]
    fn empty_document_renders_no_runs() {
        assert_eq!(preview(""), PreviewDocument::default());
    }
}
