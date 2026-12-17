//! Unit tests for GTK Read-view rendering, links, and images.

use super::{
    ImageContext, LinkHit, RenderedItem, adjusted_headings, adjusted_headings_with_prefixes,
    baseline_rise_units, code_block_ranges, content_width_for, display_dimensions,
    element_fallback_text, fit_image_display_size, heading_offset, is_thematic_break_run,
    quote_depth, resolve_image_asset_path, tag_name,
};
use cartapacio::document::markdown::parse_markdown;
use cartapacio::document::preview::{
    LinkState, PreviewContent, PreviewDocument, PreviewElement, PreviewElementDisplay,
    PreviewElementKind, PreviewHeading, PreviewRun, PreviewTag, SvgElement, render_document,
};

#[test]
fn fallback_elements_insert_text_and_advance_offsets() {
    let items = vec![
        PreviewContent::Run(PreviewRun {
            text: "α".to_owned(),
            tags: Vec::new(),
        }),
        PreviewContent::Element(PreviewElement {
            capability_id: "sample".to_owned(),
            accessible_source: "Sample".to_owned(),
            fallback_text: "βγ".to_owned(),
            display: PreviewElementDisplay::Inline,
            kind: PreviewElementKind::Unsupported,
        }),
        PreviewContent::Run(PreviewRun {
            text: "δ".to_owned(),
            tags: Vec::new(),
        }),
    ];
    let mut offset = 0;
    let mut starts = Vec::new();
    let mut rendered = String::new();
    for item in &items {
        starts.push(offset);
        let text = match item {
            PreviewContent::Run(run) => &run.text,
            PreviewContent::Element(element) => element_fallback_text(element),
        };
        rendered.push_str(text);
        offset += i32::try_from(PreviewDocument::item_char_len(item)).unwrap_or(i32::MAX);
    }
    assert_eq!(starts, vec![0, 1, 3]);
    assert_eq!(offset, 4);
    assert_eq!(rendered, "αβγδ");
}

#[test]
fn adjusted_headings_account_for_svg_anchor_placeholder_lengths() {
    let document = PreviewDocument {
        items: vec![
            PreviewContent::Run(PreviewRun {
                text: "a".to_owned(),
                tags: Vec::new(),
            }),
            PreviewContent::Element(PreviewElement {
                capability_id: "math".to_owned(),
                accessible_source: "x".to_owned(),
                fallback_text: "very long fallback".to_owned(),
                display: PreviewElementDisplay::Inline,
                kind: PreviewElementKind::Unsupported,
            }),
            PreviewContent::Run(PreviewRun {
                text: "Heading\n".to_owned(),
                tags: Vec::new(),
            }),
        ],
        headings: vec![PreviewHeading {
            ordinal: 0,
            level: 1,
            text: "Heading".to_owned(),
            char_offset: 1 + "very long fallback".chars().count(),
        }],
    };
    let headings = adjusted_headings(&document, &[1, 1, 8]);
    assert_eq!(headings[0].char_offset, 2);
}

#[test]
fn wide_centered_blocks_scale_to_readable_width() {
    let svg = SvgElement {
        svg: "<svg/>".to_owned(),
        width: 2000.0,
        height: 1000.0,
        baseline_offset: 0.0,
    };
    let (width, height) = display_dimensions(PreviewElementDisplay::BlockCentered, &svg);
    assert!(width <= 700.0);
    assert!((width / height - 2.0).abs() < 0.001);
    assert_eq!(
        display_dimensions(PreviewElementDisplay::Inline, &svg),
        (2000.0, 1000.0)
    );
}

#[test]
fn unsupported_elements_use_their_declared_fallback() {
    let element = PreviewElement {
        capability_id: "sample".to_owned(),
        accessible_source: "Source".to_owned(),
        fallback_text: "fallback".to_owned(),
        display: PreviewElementDisplay::Block,
        kind: PreviewElementKind::Unsupported,
    };
    assert_eq!(element_fallback_text(&element), "fallback");
}

#[test]
fn adjusted_headings_account_for_thematic_rule_anchor_placeholder_lengths() {
    let document = PreviewDocument {
        items: vec![
            PreviewContent::Run(PreviewRun {
                text: "────────".to_owned(),
                tags: vec![PreviewTag::ThematicBreak],
            }),
            PreviewContent::Run(PreviewRun {
                text: "\n".to_owned(),
                tags: Vec::new(),
            }),
            PreviewContent::Run(PreviewRun {
                text: "Heading\n".to_owned(),
                tags: vec![PreviewTag::Heading(1)],
            }),
        ],
        headings: vec![PreviewHeading {
            ordinal: 0,
            level: 1,
            text: "Heading".to_owned(),
            char_offset: "────────\n".chars().count(),
        }],
    };
    let headings = adjusted_headings(&document, &[1, 1, 8]);
    assert_eq!(headings[0].char_offset, 2);
}

#[test]
fn adjusted_headings_account_for_quote_rule_prefix_placeholders() {
    let document = PreviewDocument {
        items: vec![PreviewContent::Run(PreviewRun {
            text: "Heading\n".to_owned(),
            tags: vec![PreviewTag::BlockQuote(1), PreviewTag::Heading(2)],
        })],
        headings: vec![PreviewHeading {
            ordinal: 0,
            level: 2,
            text: "Heading".to_owned(),
            char_offset: 0,
        }],
    };
    let headings = adjusted_headings_with_prefixes(&document, &[9], &[1]);
    assert_eq!(headings[0].char_offset, 1);
}

#[test]
fn thematic_breaks_keep_fallback_text_and_surrounding_runs_selectable() {
    let document = render_document(&parse_markdown("Before\n\n---\n\nAfter"));
    let rule = document
        .runs()
        .find(|run| is_thematic_break_run(run))
        .expect("thematic break run");
    assert!(rule.tags.contains(&PreviewTag::ThematicBreak));
    assert_eq!(rule.text, "────────");
    assert!(document.text().contains("Before\n"));
    assert!(document.text().contains("After\n"));
    let surrounding: Vec<_> = document
        .runs()
        .filter(|run| run.text == "Before" || run.text == "After")
        .collect();
    assert_eq!(surrounding.len(), 2);
    assert!(surrounding.iter().all(|run| !is_thematic_break_run(run)));
}

#[test]
fn baseline_rise_lowers_inline_svg_by_its_baseline_offset() {
    assert_eq!(baseline_rise_units(0.0), 0);
    assert_eq!(baseline_rise_units(-2.0), 0);
    assert_eq!(baseline_rise_units(f64::NAN), 0);
    assert_eq!(baseline_rise_units(5.4), -5 * gtk4::pango::SCALE);
}

#[test]
fn link_tag_names_encode_broken_state_and_hover_text_is_accessible() {
    assert_eq!(
        tag_name(&PreviewTag::Link {
            destination: "new.md".to_owned(),
            title: None,
            state: LinkState::broken("Missing page"),
        }),
        "broken-link:new.md"
    );
    assert_eq!(
        tag_name(&PreviewTag::Link {
            destination: "home.md".to_owned(),
            title: None,
            state: LinkState::Available,
        }),
        "link:home.md"
    );
    let broken = LinkHit {
        destination: "new.md".to_owned(),
        label: "new.md".to_owned(),
        broken: true,
    };
    assert!(broken.tooltip_text().contains("broken"));
    assert!(broken.accessible_description().contains("Broken link"));
    let available = LinkHit {
        destination: "home.md".to_owned(),
        label: "Home".to_owned(),
        broken: false,
    };
    assert_eq!(available.tooltip_text(), "home.md");
    assert_eq!(available.accessible_description(), "Link to home.md");
}

#[test]
fn quote_depth_uses_deepest_nesting_tag() {
    assert_eq!(quote_depth(&[]), None);
    assert_eq!(
        quote_depth(&[PreviewTag::BlockQuote(1), PreviewTag::BlockQuote(2)]),
        Some(2)
    );
    assert_eq!(
        quote_depth(&[PreviewTag::Strong, PreviewTag::BlockQuote(1)]),
        Some(1)
    );
}

#[test]
fn heading_offsets_select_the_requested_ordinal_for_duplicate_headings() {
    let headings = vec![
        PreviewHeading {
            ordinal: 0,
            level: 1,
            text: "Same".to_owned(),
            char_offset: 2,
        },
        PreviewHeading {
            ordinal: 1,
            level: 2,
            text: "Same".to_owned(),
            char_offset: 24,
        },
    ];
    assert_eq!(heading_offset(&headings, 0), Some(2));
    assert_eq!(heading_offset(&headings, 1), Some(24));
    assert_eq!(heading_offset(&headings, 2), None);
}

fn unique_temp_dir(label: &str) -> std::path::PathBuf {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!(
        "cartapacio-read-image-{label}-{}-{id}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&path);
    std::fs::create_dir_all(&path).unwrap();
    path
}

#[test]
fn inline_images_fit_reading_width_and_keep_aspect_ratio() {
    assert_eq!(fit_image_display_size(100, 50, 700), (100, 50));
    assert_eq!(fit_image_display_size(1400, 700, 700), (700, 350));
    assert_eq!(fit_image_display_size(0, 0, 700), (1, 1));
    let narrow_width = content_width_for(320);
    assert_eq!(narrow_width, 264);
    assert_eq!(content_width_for(1000), 544);
    assert_eq!(fit_image_display_size(1400, 700, narrow_width), (264, 132));
    let element = PreviewElement {
        capability_id: "image".to_owned(),
        accessible_source: "Diagram".to_owned(),
        fallback_text: "Diagram".to_owned(),
        display: PreviewElementDisplay::Inline,
        kind: PreviewElementKind::ImageAsset {
            destination: "diagram.png".to_owned(),
            alt: "Diagram".to_owned(),
            title: None,
        },
    };
    assert_eq!(element_fallback_text(&element), "Diagram");
}

#[test]
fn image_resolution_accepts_safe_supported_assets_and_rejects_unsafe_targets() {
    use std::os::unix::fs::symlink;
    let root = unique_temp_dir("resolve");
    std::fs::create_dir_all(root.join("assets")).unwrap();
    std::fs::create_dir_all(root.join("Archive")).unwrap();
    std::fs::write(root.join("assets/diagram.png"), b"png").unwrap();
    std::fs::write(root.join("assets/notes.md"), b"# not an image").unwrap();
    std::fs::write(root.join("assets/report.pdf"), b"pdf").unwrap();
    std::fs::write(root.join("Archive/hidden.png"), b"png").unwrap();
    let external = unique_temp_dir("resolve-external");
    std::fs::write(external.join("outside.png"), b"png").unwrap();
    symlink(external.join("outside.png"), root.join("assets/link.png")).unwrap();
    let context = ImageContext {
        root: Some(root.clone()),
        note_relative: Some(std::path::PathBuf::from("Page.md")),
        ignored_folders: vec![std::path::PathBuf::from("Archive")],
    };
    assert_eq!(
        resolve_image_asset_path(&context, "assets/diagram.png"),
        Some(root.join("assets/diagram.png"))
    );
    for destination in [
        "assets/missing.png",
        "assets/notes.md",
        "assets/report.pdf",
        "assets/link.png",
        "../outside.png",
        "Archive/hidden.png",
        "https://example.com/image.png",
    ] {
        assert_eq!(
            resolve_image_asset_path(&context, destination),
            None,
            "{destination}"
        );
    }
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&external);
}

#[test]
fn code_block_ranges_span_blank_lines_and_split_syntax_runs() {
    let code = "fn a() {}\n\nfn b() {}\n";
    let code_len = code.chars().count();
    let items = vec![
        PreviewContent::Run(PreviewRun {
            text: "Intro\n".to_owned(),
            tags: Vec::new(),
        }),
        PreviewContent::Run(PreviewRun {
            text: "fn a() {}\n\n".to_owned(),
            tags: vec![
                PreviewTag::CodeBlock,
                PreviewTag::Syntax(cartapacio::theme::SyntaxRole::Keyword),
            ],
        }),
        PreviewContent::Run(PreviewRun {
            text: "fn b() {}\n".to_owned(),
            tags: vec![PreviewTag::CodeBlock],
        }),
        PreviewContent::Run(PreviewRun {
            text: "After\n".to_owned(),
            tags: Vec::new(),
        }),
    ];
    let rendered = vec![
        RenderedItem {
            length: 6,
            prefix: 0,
        },
        RenderedItem {
            length: 11,
            prefix: 0,
        },
        RenderedItem {
            length: i32::try_from(code_len - 11).expect("second code length"),
            prefix: 0,
        },
        RenderedItem {
            length: 6,
            prefix: 0,
        },
    ];
    let ranges = code_block_ranges(&items, &rendered);
    assert_eq!(ranges.len(), 1);
    assert_eq!(ranges[0].start, 6);
    assert_eq!(ranges[0].end, 6 + code_len);
}
