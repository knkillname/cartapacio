//! Raw-source Markdown styling model for the Edit view.
//!
//! The module turns a raw Markdown body into non-overlapping [`SourceRun`]
//! ranges with semantic [`SourceTag`] roles and a [`SourceLink`] index. It is
//! UI-independent: GTK adapters consume the byte ranges without mutating the
//! note text, so every source character and Markdown marker stays visible and
//! editable. Parsing reuses the strict `CommonMark` options and the existing
//! language tokenizer, and links resolve through the preview
//! [`LinkStateProvider`] so Edit view and Read view share one classification
//! path.
//!
//! ```
//! use cartapacio::document::preview::AvailableLinks;
//! use cartapacio::document::source::{SourceTag, build_source_document};
//!
//! let body = "# Title *em*";
//! let document = build_source_document(body, &AvailableLinks);
//! let heading: String = document
//!     .runs
//!     .iter()
//!     .filter(|run| run.tags.contains(&SourceTag::Heading(1)))
//!     .map(|run| &body[run.start..run.end])
//!     .collect();
//! assert_eq!(heading, "Title *em*");
//! assert!(document.runs.iter().any(|run| run.tags.contains(&SourceTag::Marker)));
//! ```
//!
//! Link destinations are resolved through [`LinkStateProvider`] so broken
//! links receive the non-color broken-link cue:
//!
//! ```
//! use cartapacio::document::preview::LinkState;
//! use cartapacio::document::source::{SourceTag, build_source_document};
//!
//! let body = "[Guide](guide.md)";
//! let document = build_source_document(body, &|destination: &str| {
//!     if destination == "guide.md" {
//!         LinkState::broken("Missing page")
//!     } else {
//!         LinkState::Available
//!     }
//! });
//! assert_eq!(document.links.len(), 1);
//! assert!(document.links[0].state.is_broken());
//! assert!(document.runs.iter().any(|run| run.tags.contains(&SourceTag::BrokenLink)));
//! ```

#[cfg(test)]
mod tests;

use std::ops::Range;

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Parser, Tag};

use crate::document::markdown::markdown_options;
use crate::document::preview::{LinkState, LinkStateProvider};
use crate::document::syntax::{SyntaxSpan, highlight};
use crate::theme::SyntaxRole;

/// Presentation role attached to styled source ranges.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceTag {
    /// Heading content with a level from 1 through 6.
    Heading(u8),
    /// Subdued Markdown delimiter or structural marker.
    Marker,
    /// Strongly emphasized content.
    Strong,
    /// Emphasized content.
    Emphasis,
    /// Inline code span content.
    CodeSpan,
    /// Fenced or indented code block content.
    CodeBlock,
    /// Syntax-highlighted token inside a code block.
    Syntax(SyntaxRole),
    /// Image alt text.
    Image,
    /// `CommonMark` link label content.
    LinkLabel,
    /// Link destination markup.
    LinkDestination,
    /// Broken link state carrying a non-color error underline cue.
    BrokenLink,
    /// Block quote content.
    BlockQuote,
    /// Ordered or unordered list item marker.
    ListMarker,
    /// Task-list marker with its checked state.
    TaskMarker(bool),
    /// Thematic break line.
    ThematicBreak,
}

impl SourceTag {
    /// Returns a stable ordering key for deterministic run tag lists.
    const fn order_key(self) -> (u8, u8) {
        match self {
            Self::Heading(level) => (0, level),
            Self::Marker => (1, 0),
            Self::Strong => (2, 0),
            Self::Emphasis => (3, 0),
            Self::Image => (4, 0),
            Self::CodeSpan => (5, 0),
            Self::CodeBlock => (6, 0),
            Self::Syntax(role) => (7, syntax_role_order(role)),
            Self::LinkLabel => (8, 0),
            Self::BrokenLink => (9, 0),
            Self::LinkDestination => (10, 0),
            Self::BlockQuote => (11, 0),
            Self::ListMarker => (12, 0),
            Self::TaskMarker(checked) => (13, if checked { 1 } else { 0 }),
            Self::ThematicBreak => (14, 0),
        }
    }
}

/// Returns the deterministic order index for a syntax token role.
const fn syntax_role_order(role: SyntaxRole) -> u8 {
    match role {
        SyntaxRole::Keyword => 0,
        SyntaxRole::Type => 1,
        SyntaxRole::Function => 2,
        SyntaxRole::String => 3,
        SyntaxRole::Number => 4,
        SyntaxRole::Comment => 5,
    }
}

/// Contiguous source range with the semantic roles that apply to it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceRun {
    /// Inclusive UTF-8 byte start offset in the raw Markdown body.
    pub start: usize,
    /// Exclusive UTF-8 byte end offset in the raw Markdown body.
    pub end: usize,
    /// Semantic roles active across the whole range.
    pub tags: Vec<SourceTag>,
}

/// Resolved link markup found in the source body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceLink {
    /// Inclusive UTF-8 byte start offset of the full link markup.
    pub start: usize,
    /// Exclusive UTF-8 byte end offset of the full link markup.
    pub end: usize,
    /// Destination exactly as parsed from the Markdown.
    pub destination: String,
    /// Presentation state resolved through the link state provider.
    pub state: LinkState,
}

/// Styled source ranges and link targets derived from a Markdown body.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct SourceDocument {
    /// Non-overlapping styled byte ranges in document order.
    pub runs: Vec<SourceRun>,
    /// Link targets in document order.
    pub links: Vec<SourceLink>,
}

impl SourceDocument {
    /// Returns the semantic tags active at one UTF-8 byte offset.
    #[must_use]
    pub fn tags_at(&self, byte_offset: usize) -> Vec<SourceTag> {
        self.runs
            .iter()
            .find(|run| run.start <= byte_offset && byte_offset < run.end)
            .map_or_else(Vec::new, |run| run.tags.clone())
    }

    /// Returns the link whose full markup contains one UTF-8 byte offset.
    #[must_use]
    pub fn link_at(&self, byte_offset: usize) -> Option<&SourceLink> {
        self.links
            .iter()
            .find(|link| link.start <= byte_offset && byte_offset < link.end)
    }
}

/// Builds source styling runs and link entries for a raw Markdown body.
///
/// The builder walks `pulldown-cmark` events with their source offsets,
/// deriving marker ranges from each construct envelope minus its child content
/// so delimiter spellings never need to be hard-coded. Incomplete markup emits
/// no enclosing construct event and therefore stays plain source text.
#[must_use]
pub fn build_source_document(body: &str, links: &dyn LinkStateProvider) -> SourceDocument {
    let mut builder = Builder {
        body,
        links,
        spans: Vec::new(),
        source_links: Vec::new(),
    };
    let mut stack: Vec<Frame> = Vec::new();
    for (event, range) in Parser::new_ext(body, markdown_options()).into_offset_iter() {
        match event {
            Event::Start(tag) => stack.push(builder.start_frame(tag, range)),
            Event::End(_) => {
                if let Some(frame) = stack.pop() {
                    let coverage = builder.finish_frame(frame);
                    if let Some(parent) = stack.last_mut() {
                        parent.coverage.extend(coverage);
                    }
                }
            }
            Event::Text(text) => Builder::handle_text(&mut stack, text.into_string(), range),
            Event::Code(code) => builder.handle_code_span(&mut stack, &code, range),
            Event::Html(_)
            | Event::InlineHtml(_)
            | Event::SoftBreak
            | Event::HardBreak
            | Event::InlineMath(_)
            | Event::DisplayMath(_)
            | Event::FootnoteReference(_) => push_coverage(&mut stack, range),
            Event::Rule => {
                builder.push_tag(range.clone(), SourceTag::ThematicBreak);
                push_coverage(&mut stack, range);
            }
            Event::TaskListMarker(checked) => {
                builder.push_tag(range.clone(), SourceTag::TaskMarker(checked));
                push_coverage(&mut stack, range);
            }
        }
    }
    let runs = normalize_runs(body.len(), builder.spans);
    SourceDocument {
        runs,
        links: builder.source_links,
    }
}

/// Collects tags, links, and chunks while walking parser events.
struct Builder<'a> {
    body: &'a str,
    links: &'a dyn LinkStateProvider,
    spans: Vec<TagSpan>,
    source_links: Vec<SourceLink>,
}

/// One tagged source byte range before boundary normalization.
#[derive(Debug, Clone)]
struct TagSpan {
    start: usize,
    end: usize,
    tag: SourceTag,
}

/// Open parser construct frame with its source envelope and child coverage.
struct Frame {
    kind: FrameKind,
    range: Range<usize>,
    coverage: Vec<Range<usize>>,
}

/// Parser construct kind tracked by the source walker.
enum FrameKind {
    Paragraph,
    Heading(u8),
    BlockQuote,
    List,
    Item,
    Emphasis,
    Strong,
    Link {
        destination: String,
        state: LinkState,
    },
    Image,
    CodeBlock {
        language: Option<String>,
        chunks: Vec<CodeChunk>,
    },
    Other,
}

/// One literal text event collected from a code block for tokenizer mapping.
struct CodeChunk {
    code_start: usize,
    text: String,
    source: Range<usize>,
}

impl Builder<'_> {
    /// Creates an open frame for a parser start tag.
    fn start_frame(&self, tag: Tag<'_>, range: Range<usize>) -> Frame {
        let kind = match tag {
            Tag::Paragraph => FrameKind::Paragraph,
            Tag::Heading { level, .. } => FrameKind::Heading(heading_level_number(level)),
            Tag::BlockQuote(_) => FrameKind::BlockQuote,
            Tag::List(_) => FrameKind::List,
            Tag::Item => FrameKind::Item,
            Tag::Emphasis => FrameKind::Emphasis,
            Tag::Strong => FrameKind::Strong,
            Tag::Link { dest_url, .. } => {
                let destination = dest_url.to_string();
                let state = self.links.link_state(&destination);
                FrameKind::Link { destination, state }
            }
            Tag::Image { .. } => FrameKind::Image,
            Tag::CodeBlock(kind) => FrameKind::CodeBlock {
                language: code_language(kind),
                chunks: Vec::new(),
            },
            _ => FrameKind::Other,
        };
        Frame {
            kind,
            range,
            coverage: Vec::new(),
        }
    }

    /// Finalizes a closing frame, emits its tags, and returns parent coverage.
    fn finish_frame(&mut self, frame: Frame) -> Vec<Range<usize>> {
        let merged = merge_ranges(&frame.coverage);
        match frame.kind {
            FrameKind::Paragraph => {
                return merged;
            }
            FrameKind::Heading(level) => {
                self.tag_envelope(&merged, SourceTag::Heading(level));
                self.push_markers(&frame.range, &merged);
            }
            FrameKind::BlockQuote => {
                self.tag_envelope(&merged, SourceTag::BlockQuote);
                self.push_markers(&frame.range, &merged);
            }
            FrameKind::List | FrameKind::Other => {}
            FrameKind::Item => {
                if let Some(first_start) = merged.first().map(|range| range.start) {
                    self.push_marker_range(frame.range.start, first_start, SourceTag::ListMarker);
                }
            }
            FrameKind::Emphasis => {
                self.tag_envelope(&merged, SourceTag::Emphasis);
                self.push_markers(&frame.range, &merged);
            }
            FrameKind::Strong => {
                self.tag_envelope(&merged, SourceTag::Strong);
                self.push_markers(&frame.range, &merged);
            }
            FrameKind::Image => {
                self.tag_envelope(&merged, SourceTag::Image);
                let destination_start = merged.last().map_or(frame.range.start, |range| range.end);
                self.push_tag(
                    destination_start..frame.range.end,
                    SourceTag::LinkDestination,
                );
                self.push_markers(&frame.range, &merged);
            }
            FrameKind::Link { destination, state } => {
                self.tag_envelope(&merged, SourceTag::LinkLabel);
                if state.is_broken() {
                    self.tag_envelope(&merged, SourceTag::BrokenLink);
                }
                let destination_start = merged.last().map_or(frame.range.start, |range| range.end);
                self.push_tag(
                    destination_start..frame.range.end,
                    SourceTag::LinkDestination,
                );
                self.push_markers(&frame.range, &merged);
                self.source_links.push(SourceLink {
                    start: frame.range.start,
                    end: frame.range.end,
                    destination,
                    state,
                });
            }
            FrameKind::CodeBlock { language, chunks } => {
                self.finish_code_block(&frame.range, &merged, language.as_deref(), &chunks);
            }
        }
        vec![frame.range]
    }

    /// Handles a literal text event, collecting code-block chunks when open.
    fn handle_text(stack: &mut [Frame], text: String, range: Range<usize>) {
        if let Some(Frame {
            kind: FrameKind::CodeBlock { chunks, .. },
            coverage,
            ..
        }) = stack.last_mut()
        {
            let code_start = chunks
                .last()
                .map_or(0, |chunk| chunk.code_start + chunk.text.len());
            chunks.push(CodeChunk {
                code_start,
                text,
                source: range.clone(),
            });
            coverage.push(range);
            return;
        }
        push_coverage(stack, range);
    }

    /// Tags a code span's inner content and marks its backtick delimiters.
    fn handle_code_span(&mut self, stack: &mut [Frame], _code: &str, range: Range<usize>) {
        let source = self.source_slice(&range);
        let leading = source.bytes().take_while(|byte| *byte == b'`').count();
        let trailing = source
            .bytes()
            .rev()
            .take_while(|byte| *byte == b'`')
            .count();
        let delimiter = leading.min(trailing);
        if delimiter > 0 && range.len() >= delimiter * 2 {
            let content_start = range.start + delimiter;
            let content_end = range.end - delimiter;
            self.push_tag(content_start..content_end, SourceTag::CodeSpan);
            self.push_marker_range(range.start, content_start, SourceTag::Marker);
            self.push_marker_range(content_end, range.end, SourceTag::Marker);
        } else {
            self.push_tag(range.clone(), SourceTag::CodeSpan);
        }
        push_coverage(stack, range);
    }

    /// Emits code-block surface, syntax token, and fence marker spans.
    fn finish_code_block(
        &mut self,
        range: &Range<usize>,
        covered: &[Range<usize>],
        language: Option<&str>,
        chunks: &[CodeChunk],
    ) {
        self.push_tag(range.clone(), SourceTag::CodeBlock);
        if !chunks.is_empty() {
            let code: String = chunks.iter().map(|chunk| chunk.text.as_str()).collect();
            for token in highlight(language, &code) {
                self.push_syntax_token(chunks, &token);
            }
        }
        self.push_markers(range, covered);
    }

    /// Maps one code-local syntax token span onto source byte ranges per chunk.
    fn push_syntax_token(&mut self, chunks: &[CodeChunk], token: &SyntaxSpan) {
        for chunk in chunks {
            let chunk_end = chunk.code_start + chunk.text.len();
            let start = token.start.max(chunk.code_start);
            let end = token.end.min(chunk_end);
            if start >= end {
                continue;
            }
            if chunk.text.len() != chunk.source.len() {
                continue;
            }
            let source_start = chunk.source.start + (start - chunk.code_start);
            let source_end = chunk.source.start + (end - chunk.code_start);
            self.push_tag(source_start..source_end, SourceTag::Syntax(token.role));
        }
    }

    /// Applies a role across the envelope of covered child ranges.
    fn tag_envelope(&mut self, covered: &[Range<usize>], tag: SourceTag) {
        if let (Some(first), Some(last)) = (covered.first(), covered.last()) {
            self.push_tag(first.start..last.end, tag);
        }
    }

    /// Adds marker tags for envelope portions not covered by child content.
    fn push_markers(&mut self, outer: &Range<usize>, covered: &[Range<usize>]) {
        let mut cursor = outer.start;
        for range in covered {
            let start = range.start.max(outer.start);
            let end = range.end.min(outer.end);
            if start > cursor {
                self.push_marker_range(cursor, start, SourceTag::Marker);
            }
            cursor = cursor.max(end);
            if cursor >= outer.end {
                break;
            }
        }
        if cursor < outer.end {
            self.push_marker_range(cursor, outer.end, SourceTag::Marker);
        }
    }

    /// Records a marker span unless the slice is only whitespace.
    fn push_marker_range(&mut self, start: usize, end: usize, tag: SourceTag) {
        if start >= end || end > self.body.len() {
            return;
        }
        let slice = &self.body[start..end];
        if slice.chars().any(|character| !character.is_whitespace()) {
            self.spans.push(TagSpan { start, end, tag });
        }
    }

    /// Records a non-empty semantic tag range within source bounds.
    fn push_tag(&mut self, range: Range<usize>, tag: SourceTag) {
        if range.start < range.end && range.end <= self.body.len() {
            self.spans.push(TagSpan {
                start: range.start,
                end: range.end,
                tag,
            });
        }
    }

    /// Returns a source slice clamped to valid UTF-8 boundaries.
    fn source_slice(&self, range: &Range<usize>) -> &str {
        self.body.get(range.clone()).unwrap_or("")
    }
}

/// Appends coverage ranges to the nearest open frame.
fn push_coverage(stack: &mut [Frame], range: Range<usize>) {
    if let Some(frame) = stack.last_mut() {
        frame.coverage.push(range);
    }
}

/// Maps parser heading levels to numeric depths.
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

/// Sorts and merges overlapping or adjacent ranges.
fn merge_ranges(ranges: &[Range<usize>]) -> Vec<Range<usize>> {
    let mut sorted: Vec<Range<usize>> = ranges.to_vec();
    sorted.sort_by_key(|range| (range.start, range.end));
    let mut merged: Vec<Range<usize>> = Vec::with_capacity(sorted.len());
    for range in sorted {
        if range.start >= range.end {
            continue;
        }
        if let Some(last) = merged.last_mut()
            && range.start <= last.end
        {
            last.end = last.end.max(range.end);
            continue;
        }
        merged.push(range);
    }
    merged
}

/// Splits overlapping tag spans at every boundary into non-overlapping runs.
fn normalize_runs(body_len: usize, spans: Vec<TagSpan>) -> Vec<SourceRun> {
    let spans: Vec<TagSpan> = spans
        .into_iter()
        .filter(|span| span.start < span.end && span.end <= body_len)
        .collect();
    let mut boundaries: Vec<usize> = spans
        .iter()
        .flat_map(|span| [span.start, span.end])
        .collect();
    boundaries.sort_unstable();
    boundaries.dedup();
    let mut runs: Vec<SourceRun> = Vec::new();
    for window in boundaries.windows(2) {
        let start = window[0];
        let end = window[1];
        let mut tags: Vec<SourceTag> = spans
            .iter()
            .filter(|span| span.start <= start && span.end >= end)
            .map(|span| span.tag)
            .collect();
        if tags.is_empty() {
            continue;
        }
        tags.sort_by_key(|tag| tag.order_key());
        tags.dedup();
        if let Some(previous) = runs.last_mut()
            && previous.end == start
            && previous.tags == tags
        {
            previous.end = end;
            continue;
        }
        runs.push(SourceRun { start, end, tags });
    }
    runs
}
