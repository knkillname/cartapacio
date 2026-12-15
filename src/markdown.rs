//! Strict `CommonMark` parsing into a block and inline tree.
//!
//! The parser wraps `pulldown-cmark` with task-list support enabled and
//! preserves source byte ranges on links so the link-rewrite pass can locate
//! the exact destination text inside the original note body. Tight list
//! paragraphs are flushed lazily so they do not merge with following blocks.

/// Parsed Markdown document containing top-level blocks.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Document {
    /// Top-level blocks in document order.
    pub blocks: Vec<Block>,
}

/// One item in a Markdown list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListItem {
    /// Blocks contained in the list item.
    pub blocks: Vec<Block>,
}

/// Block-level Markdown element.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    /// Section heading with a level from 1 to 6 and inline content.
    Heading {
        /// Heading level from 1 (`#`) through 6 (`######`).
        level: u8,
        /// Inline spans forming the heading text.
        spans: Vec<Inline>,
    },
    /// Paragraph containing inline content.
    Paragraph(Vec<Inline>),
    /// Ordered or unordered list.
    List {
        /// Whether the list uses numeric ordered markers.
        ordered: bool,
        /// Explicit starting number for ordered lists, if provided.
        start: Option<u64>,
        /// List items in document order.
        items: Vec<ListItem>,
    },
    /// Fenced or indented code block.
    CodeBlock {
        /// Trimmed fence info string, if present and non-empty.
        language: Option<String>,
        /// Literal code block text.
        text: String,
    },
    /// Block quote containing nested blocks.
    BlockQuote(Vec<Self>),
    /// Horizontal rule or other thematic break.
    ThematicBreak,
    /// Raw HTML block.
    Html(String),
}

/// Inline Markdown element.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Inline {
    /// Plain text run.
    Text(String),
    /// Inline code span text.
    Code(String),
    /// Emphasized inline content.
    Emphasis(Vec<Self>),
    /// Strongly emphasized inline content.
    Strong(Vec<Self>),
    /// Inline link with a destination and original source location.
    Link {
        /// Inline spans forming the link label.
        label: Vec<Self>,
        /// Link destination exactly as parsed.
        destination: String,
        /// Optional link title.
        title: Option<String>,
        /// Byte range of the original link markup in the source body.
        source_range: std::ops::Range<usize>,
    },
    /// Image with alt text and destination.
    Image {
        /// Inline spans forming the image alt text.
        alt: Vec<Self>,
        /// Image destination exactly as parsed.
        destination: String,
        /// Optional image title.
        title: Option<String>,
    },
    /// Markdown task list checkbox marker.
    TaskMarker(bool),
    /// Soft line break inside a paragraph.
    SoftBreak,
    /// Hard line break inside a paragraph.
    HardBreak,
    /// Raw inline HTML.
    Html(String),
}

/// Returns the `CommonMark` parser options used for notes and previews.
///
/// Task lists are enabled; all other extensions remain disabled so notes stay
/// strict `CommonMark` apart from task checkboxes.
#[must_use]
pub const fn markdown_options() -> Options {
    Options::ENABLE_TASKLISTS
}

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};

/// Open container while walking parser events before its closing tag arrives.
///
/// `pulldown-cmark` is a streaming event parser; this stack mirrors open tags
/// so inline nodes can be attached to the nearest inline container and blocks
/// to the nearest block container.
enum Frame {
    Document(Vec<Block>),
    BlockQuote(Vec<Block>),
    List {
        ordered: bool,
        start: Option<u64>,
        items: Vec<ListItem>,
    },
    ListItem(Vec<Block>),
    Paragraph(Vec<Inline>),
    TightParagraph(Vec<Inline>),
    Heading {
        level: u8,
        spans: Vec<Inline>,
    },
    Emphasis(Vec<Inline>),
    Strong(Vec<Inline>),
    Link {
        label: Vec<Inline>,
        destination: String,
        title: Option<String>,
        source_range: Option<std::ops::Range<usize>>,
    },
    Image {
        alt: Vec<Inline>,
        destination: String,
        title: Option<String>,
    },
    CodeBlock {
        language: Option<String>,
        text: String,
    },
    HtmlBlock(String),
}

impl Frame {
    /// Returns the inline sink of this frame if it can hold inline nodes.
    const fn inline_mut(&mut self) -> Option<&mut Vec<Inline>> {
        match self {
            Self::Paragraph(spans)
            | Self::TightParagraph(spans)
            | Self::Heading { spans, .. }
            | Self::Emphasis(spans)
            | Self::Strong(spans) => Some(spans),
            Self::Link { label, .. } => Some(label),
            Self::Image { alt, .. } => Some(alt),
            Self::Document(_)
            | Self::BlockQuote(_)
            | Self::List { .. }
            | Self::ListItem(_)
            | Self::CodeBlock { .. }
            | Self::HtmlBlock(_) => None,
        }
    }

    /// Returns the block sink of this frame if it can hold block nodes.
    const fn blocks_mut(&mut self) -> Option<&mut Vec<Block>> {
        match self {
            Self::Document(blocks) | Self::BlockQuote(blocks) | Self::ListItem(blocks) => {
                Some(blocks)
            }
            _ => None,
        }
    }
}

/// Parses Markdown into a document tree.
///
/// Link nodes retain the byte range of their source markup so other modules
/// can rewrite destinations without disturbing unrelated bytes. Task list
/// markers are emitted as inline [`Inline::TaskMarker`] nodes.
#[must_use]
pub fn parse_markdown(body: &str) -> Document {
    let mut stack = vec![Frame::Document(Vec::new())];
    for (event, range) in Parser::new_ext(body, markdown_options()).into_offset_iter() {
        match event {
            Event::Start(tag) => {
                // Tight list items emit inline events without a paragraph
                // wrapper; close that implicit paragraph before a real block.
                if is_block_start(&tag) {
                    flush_tight_paragraph(&mut stack);
                }
                start_tag(&mut stack, tag, range);
            }
            Event::End(tag) => {
                flush_tight_paragraph(&mut stack);
                end_tag(&mut stack, tag);
            }
            Event::Text(text) => {
                if let Some(Frame::CodeBlock { text: buffer, .. }) = stack.last_mut() {
                    buffer.push_str(&text);
                } else {
                    push_inline(&mut stack, Inline::Text(text.to_string()));
                }
            }
            Event::Code(code) => push_inline(&mut stack, Inline::Code(code.to_string())),
            Event::Html(html) => {
                if let Some(Frame::HtmlBlock(buffer)) = stack.last_mut() {
                    buffer.push_str(&html);
                } else {
                    push_block(&mut stack, Block::Html(html.to_string()));
                }
            }
            Event::InlineHtml(html) => push_inline(&mut stack, Inline::Html(html.to_string())),
            Event::SoftBreak => push_inline(&mut stack, Inline::SoftBreak),
            Event::HardBreak => push_inline(&mut stack, Inline::HardBreak),
            Event::Rule => {
                flush_tight_paragraph(&mut stack);
                push_block(&mut stack, Block::ThematicBreak);
            }
            Event::TaskListMarker(checked) => {
                push_inline(&mut stack, Inline::TaskMarker(checked));
            }
            Event::InlineMath(_) | Event::DisplayMath(_) | Event::FootnoteReference(_) => {}
        }
    }
    match stack.pop() {
        Some(Frame::Document(blocks)) => Document { blocks },
        _ => Document { blocks: Vec::new() },
    }
}

/// Returns whether a start tag begins a block container or block element.
const fn is_block_start(tag: &Tag<'_>) -> bool {
    matches!(
        tag,
        Tag::Paragraph
            | Tag::Heading { .. }
            | Tag::BlockQuote(_)
            | Tag::CodeBlock(_)
            | Tag::HtmlBlock
            | Tag::List(_)
            | Tag::Item
    )
}

/// Converts an open implicit tight-list paragraph into a real paragraph block.
fn flush_tight_paragraph(stack: &mut Vec<Frame>) {
    if matches!(stack.last(), Some(Frame::TightParagraph(_)))
        && let Some(Frame::TightParagraph(spans)) = stack.pop()
    {
        push_block(stack, Block::Paragraph(spans));
    }
}

/// Pushes the frame corresponding to an opening Markdown tag onto the stack.
fn start_tag(stack: &mut Vec<Frame>, tag: Tag<'_>, range: std::ops::Range<usize>) {
    let frame = match tag {
        Tag::Paragraph => Frame::Paragraph(Vec::new()),
        Tag::Heading { level, .. } => Frame::Heading {
            level: heading_level_number(level),
            spans: Vec::new(),
        },
        Tag::BlockQuote(_) => Frame::BlockQuote(Vec::new()),
        Tag::CodeBlock(kind) => Frame::CodeBlock {
            language: code_language(kind),
            text: String::new(),
        },
        Tag::HtmlBlock => Frame::HtmlBlock(String::new()),
        Tag::List(start) => Frame::List {
            ordered: start.is_some(),
            start,
            items: Vec::new(),
        },
        Tag::Item => Frame::ListItem(Vec::new()),
        Tag::Emphasis => Frame::Emphasis(Vec::new()),
        Tag::Strong => Frame::Strong(Vec::new()),
        Tag::Link {
            dest_url, title, ..
        } => Frame::Link {
            label: Vec::new(),
            destination: dest_url.to_string(),
            title: non_empty_title(&title),
            source_range: Some(range),
        },
        Tag::Image {
            dest_url, title, ..
        } => Frame::Image {
            alt: Vec::new(),
            destination: dest_url.to_string(),
            title: non_empty_title(&title),
        },
        _ => return,
    };
    stack.push(frame);
}

/// Pops a completed frame and appends its finished node to the parent frame.
fn end_tag(stack: &mut Vec<Frame>, tag: TagEnd) {
    match tag {
        TagEnd::Paragraph => {
            if let Some(Frame::Paragraph(spans)) = stack.pop() {
                push_block(stack, Block::Paragraph(spans));
            }
        }
        TagEnd::Heading(_) => {
            if let Some(Frame::Heading { level, spans }) = stack.pop() {
                push_block(stack, Block::Heading { level, spans });
            }
        }
        TagEnd::BlockQuote(_) => {
            if let Some(Frame::BlockQuote(blocks)) = stack.pop() {
                push_block(stack, Block::BlockQuote(blocks));
            }
        }
        TagEnd::CodeBlock => {
            if let Some(Frame::CodeBlock { language, text }) = stack.pop() {
                push_block(stack, Block::CodeBlock { language, text });
            }
        }
        TagEnd::HtmlBlock => {
            if let Some(Frame::HtmlBlock(html)) = stack.pop() {
                push_block(stack, Block::Html(html));
            }
        }
        TagEnd::List(_) => {
            if let Some(Frame::List {
                ordered,
                start,
                items,
            }) = stack.pop()
            {
                push_block(
                    stack,
                    Block::List {
                        ordered,
                        start,
                        items,
                    },
                );
            }
        }
        TagEnd::Item => {
            if let Some(Frame::ListItem(blocks)) = stack.pop()
                && let Some(Frame::List { items, .. }) = stack.last_mut()
            {
                items.push(ListItem { blocks });
            }
        }
        TagEnd::Emphasis => {
            if let Some(Frame::Emphasis(inlines)) = stack.pop() {
                push_inline(stack, Inline::Emphasis(inlines));
            }
        }
        TagEnd::Strong => {
            if let Some(Frame::Strong(inlines)) = stack.pop() {
                push_inline(stack, Inline::Strong(inlines));
            }
        }
        TagEnd::Link => {
            if let Some(Frame::Link {
                label,
                destination,
                title,
                source_range: Some(source_range),
            }) = stack.pop()
            {
                push_inline(
                    stack,
                    Inline::Link {
                        label,
                        destination,
                        title,
                        source_range,
                    },
                );
            }
        }
        TagEnd::Image => {
            if let Some(Frame::Image {
                alt,
                destination,
                title,
            }) = stack.pop()
            {
                push_inline(
                    stack,
                    Inline::Image {
                        alt,
                        destination,
                        title,
                    },
                );
            }
        }
        _ => {}
    }
}

/// Appends an inline node to the nearest inline container, creating a tight paragraph if needed.
fn push_inline(stack: &mut Vec<Frame>, inline: Inline) {
    for frame in stack.iter_mut().rev() {
        if let Some(inlines) = frame.inline_mut() {
            inlines.push(inline);
            return;
        }
    }
    stack.push(Frame::TightParagraph(vec![inline]));
}

/// Appends a block node to the nearest enclosing block container.
fn push_block(stack: &mut [Frame], block: Block) {
    for frame in stack.iter_mut().rev() {
        if let Some(blocks) = frame.blocks_mut() {
            blocks.push(block);
            return;
        }
    }
}

/// Maps parser heading levels to numeric heading depths.
const fn heading_level_number(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

/// Extracts a non-empty fence info string as the code block language.
fn code_language(kind: CodeBlockKind<'_>) -> Option<String> {
    match kind {
        CodeBlockKind::Indented => None,
        CodeBlockKind::Fenced(info) => {
            let trimmed = info.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_owned())
        }
    }
}

/// Normalizes an empty link or image title to `None`.
fn non_empty_title(title: &str) -> Option<String> {
    (!title.is_empty()).then(|| title.to_owned())
}

#[cfg(test)]
mod tests {
    use super::{Block, Document, Inline, ListItem, parse_markdown};

    fn text(value: &str) -> Inline {
        Inline::Text(value.to_owned())
    }

    fn paragraph(value: &str) -> Block {
        Block::Paragraph(vec![text(value)])
    }

    fn plain_text(inlines: &[Inline]) -> String {
        let mut output = String::new();
        for inline in inlines {
            match inline {
                Inline::Text(value) | Inline::Code(value) | Inline::Html(value) => {
                    output.push_str(value);
                }
                Inline::Emphasis(children) | Inline::Strong(children) => {
                    output.push_str(&plain_text(children));
                }
                Inline::Link { label, .. } => output.push_str(&plain_text(label)),
                Inline::Image { alt, .. } => output.push_str(&plain_text(alt)),
                Inline::TaskMarker(_) => {}
                Inline::SoftBreak | Inline::HardBreak => output.push(' '),
            }
        }
        output
    }

    #[test]
    fn headings_parse_with_levels_and_spans() {
        let document = parse_markdown("# Title\n\n## Sub *em*");
        assert_eq!(
            document,
            Document {
                blocks: vec![
                    Block::Heading {
                        level: 1,
                        spans: vec![text("Title")],
                    },
                    Block::Heading {
                        level: 2,
                        spans: vec![text("Sub "), Inline::Emphasis(vec![text("em")])],
                    },
                ],
            }
        );
    }

    #[test]
    fn paragraphs_and_inline_formatting_parse() {
        let document = parse_markdown("Hello *world* **bold** and `code`.");
        assert_eq!(
            document,
            Document {
                blocks: vec![Block::Paragraph(vec![
                    text("Hello "),
                    Inline::Emphasis(vec![text("world")]),
                    text(" "),
                    Inline::Strong(vec![text("bold")]),
                    text(" and "),
                    Inline::Code("code".to_owned()),
                    text("."),
                ])],
            }
        );
    }

    #[test]
    fn unordered_and_ordered_lists_parse() {
        let document = parse_markdown("- one\n- two\n\n3. three\n4. four");
        assert_eq!(
            document,
            Document {
                blocks: vec![
                    Block::List {
                        ordered: false,
                        start: None,
                        items: vec![
                            ListItem {
                                blocks: vec![paragraph("one")],
                            },
                            ListItem {
                                blocks: vec![paragraph("two")],
                            },
                        ],
                    },
                    Block::List {
                        ordered: true,
                        start: Some(3),
                        items: vec![
                            ListItem {
                                blocks: vec![paragraph("three")],
                            },
                            ListItem {
                                blocks: vec![paragraph("four")],
                            },
                        ],
                    },
                ],
            }
        );
    }

    #[test]
    fn nested_lists_are_represented() {
        let document = parse_markdown("- parent\n  - child");
        assert_eq!(
            document,
            Document {
                blocks: vec![Block::List {
                    ordered: false,
                    start: None,
                    items: vec![ListItem {
                        blocks: vec![
                            paragraph("parent"),
                            Block::List {
                                ordered: false,
                                start: None,
                                items: vec![ListItem {
                                    blocks: vec![paragraph("child")],
                                }],
                            },
                        ],
                    }],
                }],
            }
        );
    }

    #[test]
    fn fenced_and_indented_code_blocks_parse() {
        let document = parse_markdown("```rust\nfn main() {}\n```\n\n    indented\n");
        assert_eq!(
            document,
            Document {
                blocks: vec![
                    Block::CodeBlock {
                        language: Some("rust".to_owned()),
                        text: "fn main() {}\n".to_owned(),
                    },
                    Block::CodeBlock {
                        language: None,
                        text: "indented\n".to_owned(),
                    },
                ],
            }
        );
    }

    #[test]
    fn blockquotes_parse_nested_blocks() {
        let document = parse_markdown("> quote\n>\n> - item");
        assert_eq!(
            document,
            Document {
                blocks: vec![Block::BlockQuote(vec![
                    paragraph("quote"),
                    Block::List {
                        ordered: false,
                        start: None,
                        items: vec![ListItem {
                            blocks: vec![paragraph("item")],
                        }],
                    },
                ])],
            }
        );
    }

    #[test]
    fn standard_links_keep_label_and_destination() {
        let source = "[Cartapacio](notes/home.md \"Home\")";
        let document = parse_markdown(source);
        assert_eq!(
            document,
            Document {
                blocks: vec![Block::Paragraph(vec![Inline::Link {
                    label: vec![text("Cartapacio")],
                    destination: "notes/home.md".to_owned(),
                    title: Some("Home".to_owned()),
                    source_range: 0..source.len(),
                }])],
            }
        );
        let Document { blocks } = document;
        let Block::Paragraph(inlines) = &blocks[0] else {
            panic!("expected paragraph");
        };
        let Inline::Link {
            source_range,
            destination,
            ..
        } = &inlines[0]
        else {
            panic!("expected link");
        };
        assert_eq!(&source[source_range.clone()], source);
        assert_eq!(destination, "notes/home.md");
    }

    #[test]
    fn camel_case_and_bare_urls_stay_plain_text() {
        let input = "SomePageName and https://example.com";
        let document = parse_markdown(input);
        assert_eq!(
            document,
            Document {
                blocks: vec![paragraph(input)]
            }
        );
        let Document { blocks } = document;
        let Block::Paragraph(inlines) = &blocks[0] else {
            panic!("expected paragraph");
        };
        assert!(
            inlines
                .iter()
                .all(|inline| !matches!(inline, Inline::Link { .. }))
        );
        assert_eq!(plain_text(inlines), input);
    }

    #[test]
    fn task_list_markers_parse_as_inlines() {
        let document = parse_markdown("- [ ] Buy milk\n- [x] Done");
        assert_eq!(
            document,
            Document {
                blocks: vec![Block::List {
                    ordered: false,
                    start: None,
                    items: vec![
                        ListItem {
                            blocks: vec![Block::Paragraph(vec![
                                Inline::TaskMarker(false),
                                text("Buy milk"),
                            ])],
                        },
                        ListItem {
                            blocks: vec![Block::Paragraph(vec![
                                Inline::TaskMarker(true),
                                text("Done"),
                            ])],
                        },
                    ],
                }],
            }
        );
    }

    #[test]
    fn thematic_break_and_soft_hard_breaks_parse() {
        let document = parse_markdown("line one\nline two  \nline three\n\n---");
        assert_eq!(
            document,
            Document {
                blocks: vec![
                    Block::Paragraph(vec![
                        text("line one"),
                        Inline::SoftBreak,
                        text("line two"),
                        Inline::HardBreak,
                        text("line three"),
                    ]),
                    Block::ThematicBreak,
                ],
            }
        );
    }

    #[test]
    fn empty_markdown_produces_no_blocks() {
        assert_eq!(parse_markdown(""), Document { blocks: Vec::new() });
    }
}
