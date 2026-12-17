//! Unit tests for preview rendering and link-state presentation.

use super::{
    LinkState, PreviewContent, PreviewContext, PreviewDocument, PreviewElement,
    PreviewElementDisplay, PreviewElementKind, PreviewHeading, PreviewRun, PreviewTag,
    render_document, render_document_with, render_document_with_links,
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
        document
            .runs()
            .any(|run| { run.text == "nested" && run.tags.contains(&PreviewTag::ListDepth(1)) })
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
    let document = preview("```\nplain text\n```\n\n```unknown\nmystery\n```\n\n    indented\n");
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
    let prefix =
        "Café\n\nSee docs and é $x$.\n\n• ☒ Pending\n\nfn main() {\n    let x = 42; // ok\n}\n\n";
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
    let document = preview("[Home](notes/home.md \"Home\") and SomePageName https://example.com");
    assert_eq!(
        find_run(&document, "Home"),
        &PreviewRun {
            text: "Home".to_owned(),
            tags: vec![PreviewTag::Link {
                destination: "notes/home.md".to_owned(),
                title: Some("Home".to_owned()),
                state: LinkState::Available,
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
    assert!(
        document
            .runs()
            .any(|run| { run.text == "☒ " && run.tags.contains(&PreviewTag::TaskMarker(false)) })
    );
    assert!(
        document
            .runs()
            .any(|run| { run.text == "☑ " && run.tags.contains(&PreviewTag::TaskMarker(true)) })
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

#[test]
fn link_states_mark_pending_and_missing_links_broken() {
    let document = parse_markdown("[Page](page.md) and [New](new.md)");
    let preview = render_document_with_links(
        &document,
        &FeatureSet::empty(),
        &PreviewContext::default(),
        &|destination: &str| {
            if destination == "new.md" {
                LinkState::broken("Missing page")
            } else {
                LinkState::Available
            }
        },
    );
    let states: Vec<(&str, bool, Option<&str>)> = preview
        .runs()
        .flat_map(|run| run.tags.iter())
        .filter_map(|tag| match tag {
            PreviewTag::Link {
                destination, state, ..
            } => Some((destination.as_str(), state.is_broken(), state.description())),
            _ => None,
        })
        .collect();
    assert_eq!(
        states,
        vec![
            ("page.md", false, None),
            ("new.md", true, Some("Missing page")),
        ]
    );
}

#[test]
fn image_assets_become_declarative_elements_with_alt_fallback() {
    let document = preview("Before ![Diagram](assets/diagram.svg \"Title\") after");
    let elements: Vec<_> = document.elements().collect();
    assert_eq!(elements.len(), 1);
    let element = elements[0];
    assert_eq!(element.capability_id, "image");
    assert_eq!(element.accessible_source, "Diagram");
    assert_eq!(element.fallback_text, "Diagram");
    assert_eq!(
        element.kind,
        PreviewElementKind::ImageAsset {
            destination: "assets/diagram.svg".to_owned(),
            alt: "Diagram".to_owned(),
            title: Some("Title".to_owned()),
        }
    );
    assert!(document.text().contains("Before Diagram after"));
    assert!(document.runs().all(|run| {
        !run.tags
            .iter()
            .any(|tag| matches!(tag, PreviewTag::Link { .. }))
    }));
    let unlabeled = preview("![](assets/logo.png)");
    let element = unlabeled.elements().next().expect("image element");
    assert_eq!(element.accessible_source, "assets/logo.png");
    assert_eq!(element.fallback_text, "assets/logo.png");
}
