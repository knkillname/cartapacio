//! Unit tests for the Edit-view source presentation model.

use super::{SourceDocument, SourceRun, SourceTag, build_source_document};
use crate::document::preview::{AvailableLinks, LinkState, LinkStateProvider};

fn slice<'a>(body: &'a str, run: &SourceRun) -> &'a str {
    &body[run.start..run.end]
}

fn tagged<'a>(body: &'a str, document: &SourceDocument, tag: SourceTag) -> Vec<&'a str> {
    document
        .runs
        .iter()
        .filter(|run| run.tags.contains(&tag))
        .map(|run| slice(body, run))
        .collect()
}

fn plain(body: &str) -> SourceDocument {
    build_source_document(body, &AvailableLinks)
}

fn assert_valid_runs(body: &str, document: &SourceDocument) {
    let mut previous_end = 0;
    for run in &document.runs {
        assert!(run.start < run.end, "empty run {run:?}");
        assert!(run.end <= body.len(), "out-of-bounds run {run:?}");
        assert!(
            run.start >= previous_end,
            "overlapping or unsorted run {run:?}"
        );
        assert!(
            body.is_char_boundary(run.start),
            "non-boundary start {run:?}"
        );
        assert!(body.is_char_boundary(run.end), "non-boundary end {run:?}");
        assert!(!run.tags.is_empty(), "untagged run {run:?}");
        let mut tags = run.tags.clone();
        tags.sort_by_key(|tag| tag.order_key());
        tags.dedup();
        assert_eq!(tags, run.tags, "tags not sorted or duplicated: {run:?}");
        previous_end = run.end;
    }
}

struct BrokenMissing;

impl LinkStateProvider for BrokenMissing {
    fn link_state(&self, destination: &str) -> LinkState {
        if destination == "missing.md" {
            LinkState::broken("Missing page")
        } else {
            LinkState::Available
        }
    }
}

fn joined_tagged(body: &str, document: &SourceDocument, tag: SourceTag) -> String {
    tagged(body, document, tag).concat()
}

#[test]
fn empty_markdown_produces_no_runs_or_links() {
    let document = plain("");
    assert_eq!(document.runs, []);
    assert_eq!(document.links, []);
    assert_eq!(document.tags_at(0), []);
    assert!(document.link_at(0).is_none());
}

#[test]
fn runs_stay_sorted_non_overlapping_and_within_byte_bounds() {
    let body = "# Title *em* **bold** `code` [label](note.md) ![alt](img.png)\n\n> quote\n\n```rust\nfn main() {}\n```\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
}

#[test]
fn headings_style_content_and_subdue_visible_markers() {
    let body = "## Title";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        tagged(body, &document, SourceTag::Heading(2)),
        vec!["Title"]
    );
    assert_eq!(tagged(body, &document, SourceTag::Marker), vec!["## "]);
}

#[test]
fn inline_constructs_keep_markers_visible() {
    let body = "Some **bold** and *em* and `code`.";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(tagged(body, &document, SourceTag::Strong), vec!["bold"]);
    assert_eq!(tagged(body, &document, SourceTag::Emphasis), vec!["em"]);
    assert_eq!(tagged(body, &document, SourceTag::CodeSpan), vec!["code"]);
    let markers = tagged(body, &document, SourceTag::Marker);
    assert!(markers.contains(&"**"));
    assert!(markers.contains(&"*"));
    assert!(markers.contains(&"`"));
}

#[test]
fn nested_emphasis_combines_strong_and_emphasis_tags() {
    let body = "***both***";
    let document = plain(body);
    assert_valid_runs(body, &document);
    let both = document
        .runs
        .iter()
        .find(|run| {
            run.tags.contains(&SourceTag::Strong) && run.tags.contains(&SourceTag::Emphasis)
        })
        .expect("combined strong and emphasis run");
    assert_eq!(slice(body, both), "both");
    assert!(
        document
            .runs
            .iter()
            .any(|run| run.tags.contains(&SourceTag::Marker) && slice(body, run) == "*")
    );
}

#[test]
fn multibyte_text_uses_utf8_byte_offsets() {
    let body = "# Título *ñandú* y `código`";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        joined_tagged(body, &document, SourceTag::Heading(1)),
        "Título *ñandú* y `código`"
    );
    assert_eq!(tagged(body, &document, SourceTag::Emphasis), vec!["ñandú"]);
    assert_eq!(tagged(body, &document, SourceTag::CodeSpan), vec!["código"]);
    assert!(
        document
            .runs
            .iter()
            .any(|run| run.tags.contains(&SourceTag::Marker) && slice(body, run) == "# ")
    );
}

#[test]
fn crlf_sources_keep_content_and_marker_offsets() {
    let body = "line one\r\nline two\r\n\r\n**bold**";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(tagged(body, &document, SourceTag::Strong), vec!["bold"]);
    let markers = tagged(body, &document, SourceTag::Marker);
    assert_eq!(markers, vec!["**", "**"]);
}

#[test]
fn incomplete_markup_stays_plain_until_the_parser_recognizes_it() {
    let body = "unclosed *em and ```\ncode\n";
    let document = plain(body);
    assert_eq!(document.runs, []);
    assert_eq!(document.links, []);
}

#[test]
fn block_constructs_receive_semantic_roles() {
    let body = "> quote\n\n- [x] task\n\n1. ordered\n\n---\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        tagged(body, &document, SourceTag::BlockQuote),
        vec!["quote"]
    );
    let markers = tagged(body, &document, SourceTag::Marker);
    assert!(markers.contains(&"> "));
    let list_markers = tagged(body, &document, SourceTag::ListMarker);
    assert!(list_markers.contains(&"- "));
    assert!(list_markers.contains(&"1. "));
    assert_eq!(
        tagged(body, &document, SourceTag::TaskMarker(true)),
        vec!["[x]"]
    );
    assert!(
        tagged(body, &document, SourceTag::ThematicBreak)
            .iter()
            .any(|text| text.trim() == "---")
    );
}

#[test]
fn unchecked_and_checked_task_markers_keep_their_state() {
    let body = "- [ ] todo\n- [x] done";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        tagged(body, &document, SourceTag::TaskMarker(false)),
        vec!["[ ]"]
    );
    assert_eq!(
        tagged(body, &document, SourceTag::TaskMarker(true)),
        vec!["[x]"]
    );
}

#[test]
fn setext_headings_mark_the_underline_region() {
    let body = "Setext\n======\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        tagged(body, &document, SourceTag::Heading(1)),
        vec!["Setext"]
    );
    assert!(
        tagged(body, &document, SourceTag::Marker)
            .iter()
            .any(|marker| marker.contains("======"))
    );
}

#[test]
fn images_style_alt_text_and_subdue_destination() {
    let body = "![Alt](img.png)";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(tagged(body, &document, SourceTag::Image), vec!["Alt"]);
    assert!(
        tagged(body, &document, SourceTag::LinkDestination)
            .iter()
            .any(|text| text.contains("img.png"))
    );
    assert!(
        tagged(body, &document, SourceTag::Marker)
            .iter()
            .any(|text| text.contains("!["))
    );
}

#[test]
fn fenced_code_highlights_supported_language_and_subdues_fences() {
    let body = "```rust\nfn main() {}\n```\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        joined_tagged(body, &document, SourceTag::CodeBlock),
        "```rust\nfn main() {}\n```"
    );
    assert_eq!(
        tagged(
            body,
            &document,
            SourceTag::Syntax(crate::theme::SyntaxRole::Keyword)
        ),
        vec!["fn"]
    );
    assert_eq!(
        tagged(
            body,
            &document,
            SourceTag::Syntax(crate::theme::SyntaxRole::Function)
        ),
        vec!["main"]
    );
    let markers = tagged(body, &document, SourceTag::Marker);
    assert!(markers.iter().any(|marker| marker.contains("```rust")));
    assert!(markers.iter().any(|marker| marker.trim() == "```"));
}

#[test]
fn untagged_indented_and_unsupported_code_blocks_stay_plain() {
    let body = "```\nfn main() {}\n```\n\n    let x = 1;\n\n```unknown\nfn f() {}\n```\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert!(!document.runs.iter().any(|run| {
        run.tags
            .iter()
            .any(|tag| matches!(tag, SourceTag::Syntax(_)))
    }));
    let code = tagged(body, &document, SourceTag::CodeBlock);
    assert!(code.iter().any(|text| text.contains("fn main() {}")));
    assert!(code.iter().any(|text| text.contains("let x = 1;")));
    assert!(code.iter().any(|text| text.contains("fn f() {}")));
}

#[test]
fn crlf_code_blocks_map_syntax_tokens_to_source_ranges() {
    let body = "```rust\r\nfn main() {}\r\n```\r\n";
    let document = plain(body);
    assert_valid_runs(body, &document);
    assert_eq!(
        tagged(
            body,
            &document,
            SourceTag::Syntax(crate::theme::SyntaxRole::Keyword)
        ),
        vec!["fn"]
    );
    assert_eq!(
        tagged(
            body,
            &document,
            SourceTag::Syntax(crate::theme::SyntaxRole::Function)
        ),
        vec!["main"]
    );
    assert!(joined_tagged(body, &document, SourceTag::CodeBlock).contains("fn main() {}"));
}

#[test]
fn links_resolve_available_and_broken_states_through_provider() {
    let body = "[Home](home.md) and [Missing](missing.md)";
    let document = build_source_document(body, &BrokenMissing);
    assert_valid_runs(body, &document);
    assert_eq!(document.links.len(), 2);
    assert_eq!(
        &body[document.links[0].start..document.links[0].end],
        "[Home](home.md)"
    );
    assert_eq!(document.links[0].destination, "home.md");
    assert_eq!(document.links[0].state, LinkState::Available);
    assert_eq!(
        &body[document.links[1].start..document.links[1].end],
        "[Missing](missing.md)"
    );
    assert_eq!(document.links[1].destination, "missing.md");
    assert!(document.links[1].state.is_broken());
    assert_eq!(
        tagged(body, &document, SourceTag::LinkLabel),
        vec!["Home", "Missing"]
    );
    assert_eq!(
        tagged(body, &document, SourceTag::BrokenLink),
        vec!["Missing"]
    );
    assert_eq!(
        tagged(body, &document, SourceTag::LinkDestination)
            .iter()
            .filter(|text| text.contains("missing.md"))
            .count(),
        1
    );
    let offset = body.find("missing.md").expect("destination offset");
    assert_eq!(
        document
            .link_at(offset)
            .map(|link| link.destination.as_str()),
        Some("missing.md")
    );
    assert!(
        document
            .tags_at(offset)
            .contains(&SourceTag::LinkDestination)
    );
}

#[test]
fn reference_and_autolinks_keep_source_ranges_and_destinations() {
    let body = "[ref][id] and <https://example.com>\n\n[id]: https://example.com\n";
    let document = build_source_document(body, &BrokenMissing);
    assert_valid_runs(body, &document);
    assert_eq!(document.links.len(), 2);
    assert_eq!(
        &body[document.links[0].start..document.links[0].end],
        "[ref][id]"
    );
    assert_eq!(document.links[0].destination, "https://example.com");
    assert_eq!(document.links[0].state, LinkState::Available);
    assert_eq!(
        &body[document.links[1].start..document.links[1].end],
        "<https://example.com>"
    );
}
