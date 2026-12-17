//! Unit tests for the Edit-view buffer adapter, scheduler, and link decisions.

use gtk::prelude::*;
use gtk4 as gtk;

use cartapacio::document::preview::{AvailableLinks, LinkState, LinkStateProvider};
use cartapacio::document::source::{SourceTag, build_source_document};
use cartapacio::theme::{ColorTheme, ReadPalette, Rgb};

use super::EditorSession;
use super::buffer::{
    apply_source_document, byte_offset_for_char, code_block_char_ranges, map_byte_offsets,
    plan_tag_applications,
};
use super::links::{ctrl_pressed, hit_activates, link_click_at_offset};
use super::style::{EditorStyle, managed_roles, tag_name};
use crate::app::buffer_is_modified;

fn char_slice(text: &str, start: usize, end: usize) -> &str {
    let start_byte = byte_offset_for_char(text, start);
    let end_byte = byte_offset_for_char(text, end);
    &text[start_byte..end_byte]
}

fn char_offset_of(text: &str, needle: &str) -> usize {
    let byte = text.find(needle).expect("needle present");
    text[..byte].chars().count()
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

#[test]
fn byte_to_char_mapping_is_linear_utf8_safe_and_clamps_stale_offsets() {
    let text = "aé中z";
    let boundaries = [0, 1, 2, 3, 4, 6, 7, 10];
    assert_eq!(
        map_byte_offsets(text, &boundaries),
        vec![0, 1, 2, 2, 3, 3, 4, 4]
    );
    assert_eq!(byte_offset_for_char(text, 0), 0);
    assert_eq!(byte_offset_for_char(text, 1), 1);
    assert_eq!(byte_offset_for_char(text, 2), 3);
    assert_eq!(byte_offset_for_char(text, 3), 6);
    assert_eq!(byte_offset_for_char(text, 4), 7);
    assert_eq!(byte_offset_for_char(text, 99), text.len());
}

#[test]
fn tag_plan_preserves_raw_utf8_text_and_uses_managed_tag_names() {
    let body = "# Título *ñ*";
    let document = build_source_document(body, &AvailableLinks);
    let applications = plan_tag_applications(body, &document);
    let marker = applications
        .iter()
        .find(|application| application.name == tag_name(SourceTag::Marker))
        .expect("marker tag application");
    assert_eq!(char_slice(body, marker.start, marker.end), "# ");
    let heading: String = applications
        .iter()
        .filter(|application| application.name == tag_name(SourceTag::Heading(1)))
        .map(|application| char_slice(body, application.start, application.end))
        .collect();
    assert_eq!(heading, "Título *ñ*");
    let emphasis = applications
        .iter()
        .find(|application| application.name == tag_name(SourceTag::Emphasis))
        .expect("emphasis tag application");
    assert_eq!(char_slice(body, emphasis.start, emphasis.end), "ñ");
    let char_count = body.chars().count();
    assert!(
        applications
            .iter()
            .all(|application| application.start < application.end
                && application.end <= char_count)
    );
    let managed: Vec<String> = managed_roles().into_iter().map(tag_name).collect();
    assert!(
        applications
            .iter()
            .all(|application| managed.contains(&application.name))
    );
}

#[test]
fn incomplete_markup_produces_no_tag_applications() {
    let body = "unclosed *em and ```\ncode\n";
    let document = build_source_document(body, &AvailableLinks);
    assert_eq!(plan_tag_applications(body, &document), []);
    assert_eq!(body, "unclosed *em and ```\ncode\n");
}

#[test]
fn code_block_syntax_applications_map_to_copyable_source_slices() {
    let body = "```rust\nfn main() {}\n```\n";
    let document = build_source_document(body, &AvailableLinks);
    let applications = plan_tag_applications(body, &document);
    let keyword = applications
        .iter()
        .find(|application| {
            application.name == tag_name(SourceTag::Syntax(cartapacio::theme::SyntaxRole::Keyword))
        })
        .expect("keyword application");
    assert_eq!(char_slice(body, keyword.start, keyword.end), "fn");
    let function = applications
        .iter()
        .find(|application| {
            application.name == tag_name(SourceTag::Syntax(cartapacio::theme::SyntaxRole::Function))
        })
        .expect("function application");
    assert_eq!(char_slice(body, function.start, function.end), "main");
    let code_block: String = applications
        .iter()
        .filter(|application| application.name == tag_name(SourceTag::CodeBlock))
        .map(|application| char_slice(body, application.start, application.end))
        .collect();
    assert_eq!(code_block, "```rust\nfn main() {}\n```");
}

#[test]
fn code_block_ranges_cover_fences_blank_lines_and_separate_blocks() {
    let fenced = "```rust\nfn a() {}\n\nfn b() {}\n```";
    let body = format!("{fenced}\n\nParagraph\n\n{}\n", "```\nplain\n```");
    let document = build_source_document(&body, &BrokenMissing);
    let ranges = code_block_char_ranges(&body, &document);
    assert_eq!(ranges.len(), 2);
    assert_eq!(char_slice(&body, ranges[0].start, ranges[0].end), fenced);
    assert_eq!(
        char_slice(&body, ranges[1].start, ranges[1].end),
        "```\nplain\n```"
    );
}

#[test]
fn editor_session_coalesces_repeated_restyle_requests() {
    let session = EditorSession::new();
    assert!(session.claim_restyle());
    assert!(!session.claim_restyle());
    session.finish_restyle();
    assert!(session.claim_restyle());
    assert!(!session.claim_restyle());
    session.finish_restyle();
}

#[test]
fn source_planning_does_not_change_buffer_dirty_tracking() {
    let baseline = "# Title\n\nBody\n";
    let body = "# Title\n\nEdited body\n";
    let document = build_source_document(body, &AvailableLinks);
    let _applications = plan_tag_applications(body, &document);
    assert!(!buffer_is_modified(body, body));
    assert!(buffer_is_modified(body, baseline));
}

#[test]
fn ctrl_click_hits_resolve_modifiers_and_broken_state() {
    assert!(ctrl_pressed(gtk::gdk::ModifierType::CONTROL_MASK));
    assert!(!ctrl_pressed(gtk::gdk::ModifierType::SHIFT_MASK));
    assert!(!ctrl_pressed(gtk::gdk::ModifierType::empty()));

    let body = "ñ [Guide](guide.md) y [Missing](missing.md)";
    let document = build_source_document(body, &BrokenMissing);
    let guide_char = char_offset_of(body, "Guide");
    let hit = link_click_at_offset(
        body,
        &document,
        gtk::gdk::ModifierType::CONTROL_MASK,
        guide_char,
    )
    .expect("available link hit");
    assert_eq!(hit.destination, "guide.md");
    assert!(!hit.broken);
    assert!(hit_activates(&hit));

    let missing_char = char_offset_of(body, "missing.md");
    let broken_hit = link_click_at_offset(
        body,
        &document,
        gtk::gdk::ModifierType::CONTROL_MASK,
        missing_char,
    )
    .expect("broken link hit");
    assert_eq!(broken_hit.destination, "missing.md");
    assert!(broken_hit.broken);
    assert!(!hit_activates(&broken_hit));

    assert!(
        link_click_at_offset(body, &document, gtk::gdk::ModifierType::empty(), guide_char,)
            .is_none()
    );
    assert!(
        link_click_at_offset(body, &document, gtk::gdk::ModifierType::CONTROL_MASK, 0,).is_none()
    );
}

#[test]
fn style_refresh_updates_palette_and_contrast_without_changing_tag_ranges() {
    let body = "# Title *em* [Home](home.md) [Missing](missing.md)\n\n```rust\nfn main() {}\n```\n";
    let document = build_source_document(body, &BrokenMissing);
    let before = plan_tag_applications(body, &document);
    assert!(
        before
            .iter()
            .any(|application| application.name == tag_name(SourceTag::BrokenLink))
    );

    let dark_palette = ReadPalette::derive_with_theme(
        Rgb::new(0xf0, 0xf0, 0xf0),
        Rgb::new(0x1d, 0x1d, 0x20),
        Rgb::new(0x35, 0x84, 0xe4),
        false,
        ColorTheme::Monokai,
    );
    let dark = EditorStyle::new(dark_palette, "DejaVu Sans Mono", 1.0, true, false);
    let contrast_palette = ReadPalette::derive_with_theme(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::new(0xff, 0xff, 0xff),
        Rgb::new(0x1c, 0x71, 0xd8),
        true,
        ColorTheme::Automatic,
    );
    let contrast = EditorStyle::new(contrast_palette, "DejaVu Sans Mono", 1.0, true, false);

    let dark_heading = dark.tag_properties(SourceTag::Heading(1));
    let contrast_heading = contrast.tag_properties(SourceTag::Heading(1));
    assert_ne!(dark_heading.foreground, contrast_heading.foreground);
    assert_eq!(dark_heading.scale, contrast_heading.scale);
    assert_eq!(dark_heading.weight, contrast_heading.weight);
    assert_eq!(
        dark.tag_properties(SourceTag::CodeSpan).underline,
        Some(gtk::pango::Underline::None)
    );
    assert_eq!(
        contrast.tag_properties(SourceTag::CodeSpan).underline,
        Some(gtk::pango::Underline::Single)
    );
    assert_eq!(
        contrast.tag_properties(SourceTag::BrokenLink).underline,
        Some(gtk::pango::Underline::Error)
    );
    assert_eq!(plan_tag_applications(body, &document), before);
}

#[test]
fn monospace_font_and_scale_refresh_update_metrics_without_changing_ranges() {
    let body = "# Title *em* [Home](home.md)\n\n```rust\nfn main() {}\n```\n";
    let document = build_source_document(body, &BrokenMissing);
    let before = plan_tag_applications(body, &document);
    let palette = ReadPalette::derive_with_theme(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::new(0xff, 0xff, 0xff),
        Rgb::new(0x1c, 0x71, 0xd8),
        false,
        ColorTheme::Automatic,
    );
    let initial = EditorStyle::new(palette, "DejaVu Sans Mono", 1.0, false, false);
    let refreshed = EditorStyle::new(palette, "Liberation Mono", 2.0, false, false);

    assert_eq!(initial.monospace_family, "DejaVu Sans Mono");
    assert_eq!(initial.scale_factor(), 1.0);
    assert_eq!(refreshed.monospace_family, "Liberation Mono");
    assert_eq!(refreshed.scale_factor(), 2.0);
    assert!(refreshed.base_properties().monospace);
    assert_eq!(
        refreshed.tag_properties(SourceTag::Heading(1)).scale,
        Some(1.0)
    );
    assert_eq!(plan_tag_applications(body, &document), before);
}

#[test]
fn gtk_buffer_adapter_preserves_text_cursor_selection_and_scroll() {
    if std::env::var_os("CARTAPACIO_GTK_CHILD").is_none() {
        let exe = std::env::current_exe().expect("test executable path");
        let status = std::process::Command::new(exe)
            .arg("--exact")
            .arg("app::editor::tests::gtk_buffer_child")
            .arg("--nocapture")
            .env("CARTAPACIO_GTK_CHILD", "1")
            .status()
            .expect("spawn GTK child test");
        assert!(status.success(), "GTK child test failed");
        return;
    }
    gtk_buffer_child_impl();
}

#[test]
fn gtk_buffer_child() {
    if std::env::var_os("CARTAPACIO_GTK_CHILD").is_none() {
        return;
    }
    gtk_buffer_child_impl();
}

fn gtk_buffer_child_impl() {
    if gtk::init().is_err() {
        return;
    }
    let body = "# Título *ñ* and [Home](home.md)\n\n```rust\nfn main() {}\n\n// end\n```\n";
    let buffer = gtk::TextBuffer::new(None);
    buffer.set_text(body);
    let view = crate::app::code_background::new_code_background_view();
    view.set_buffer(Some(&buffer));
    let adjustment = gtk::Adjustment::new(75.0, 0.0, 200.0, 10.0, 50.0, 50.0);
    assert!((adjustment.value() - 75.0).abs() < f64::EPSILON);
    buffer.place_cursor(&buffer.iter_at_offset(7));
    buffer.select_range(&buffer.iter_at_offset(2), &buffer.iter_at_offset(8));
    let cursor_offset = buffer.iter_at_mark(&buffer.get_insert()).offset();
    let selection_text = buffer
        .text(&buffer.iter_at_offset(2), &buffer.iter_at_offset(8), true)
        .to_string();

    let document = build_source_document(body, &BrokenMissing);
    apply_source_document(
        &view,
        &document,
        &test_style_with(false, "DejaVu Sans Mono", 1.0),
    );
    let preserved_selection = Some((2, 8, selection_text.as_str()));
    assert_gtk_state(
        &buffer,
        body,
        &adjustment,
        cursor_offset,
        preserved_selection,
    );
    assert_gtk_tags(&buffer, body);
    let background_ranges = crate::app::code_background::code_background_ranges(&view);
    assert_eq!(background_ranges.len(), 1);
    assert_eq!(
        char_slice(body, background_ranges[0].start, background_ranges[0].end),
        "```rust\nfn main() {}\n\n// end\n```"
    );
    let heading = buffer
        .tag_table()
        .lookup("source-heading-1")
        .expect("heading tag");
    let before_priority = heading.priority();
    let refreshed = test_style_with(true, "Liberation Mono", 2.0);
    assert_eq!(refreshed.scale_factor(), 2.0);
    apply_source_document(&view, &document, &refreshed);
    assert_gtk_state(
        &buffer,
        body,
        &adjustment,
        cursor_offset,
        preserved_selection,
    );
    assert_eq!(heading.priority(), before_priority);
    let table = buffer.tag_table();
    let base = table.lookup("source-base").expect("base tag");
    assert_eq!(base.family().as_deref(), Some("Liberation Mono"));
    assert!((base.scale() - 1.0).abs() < f64::EPSILON);
    let code_span = table.lookup("source-code-span").expect("code span tag");
    assert_eq!(code_span.underline(), gtk::pango::Underline::Single);
    assert_coalesced_schedule();
}

fn test_style_with(high_contrast: bool, family: &str, scale: f64) -> EditorStyle {
    EditorStyle::new(
        ReadPalette::derive_with_theme(
            Rgb::new(0x20, 0x20, 0x20),
            Rgb::new(0xff, 0xff, 0xff),
            Rgb::new(0x1c, 0x71, 0xd8),
            high_contrast,
            ColorTheme::Automatic,
        ),
        family,
        scale,
        false,
        false,
    )
}

fn assert_gtk_state(
    buffer: &gtk::TextBuffer,
    body: &str,
    adjustment: &gtk::Adjustment,
    cursor_offset: i32,
    selection: Option<(i32, i32, &str)>,
) {
    assert_eq!(
        buffer
            .text(&buffer.start_iter(), &buffer.end_iter(), true)
            .as_str(),
        body
    );
    assert_eq!(
        buffer.iter_at_mark(&buffer.get_insert()).offset(),
        cursor_offset
    );
    assert!((adjustment.value() - 75.0).abs() < f64::EPSILON);
    if let Some((start, end, expected)) = selection {
        let bounds = buffer.selection_bounds().expect("selection preserved");
        assert_eq!(bounds.0.offset(), start);
        assert_eq!(bounds.1.offset(), end);
        assert_eq!(buffer.text(&bounds.0, &bounds.1, true).as_str(), expected);
    }
}

fn assert_gtk_tags(buffer: &gtk::TextBuffer, body: &str) {
    let table = buffer.tag_table();
    let marker = table.lookup("source-marker").expect("marker tag");
    let heading = table.lookup("source-heading-1").expect("heading tag");
    let syntax = table.lookup("source-syntax-keyword").expect("syntax tag");
    assert!(buffer.iter_at_offset(0).has_tag(&marker));
    assert!(buffer.iter_at_offset(2).has_tag(&heading));
    assert!(!buffer.iter_at_offset(2).has_tag(&marker));
    assert!(marker.priority() > heading.priority());
    let keyword_offset = body.find("fn main").expect("keyword byte offset");
    let keyword_char = body[..keyword_offset].chars().count();
    let keyword_char = i32::try_from(keyword_char).expect("keyword offset fits");
    assert!(buffer.iter_at_offset(keyword_char).has_tag(&syntax));
}

fn assert_coalesced_schedule() {
    let session = EditorSession::new();
    let runs = std::rc::Rc::new(std::cell::Cell::new(0));
    for _ in 0..3 {
        let runs = std::rc::Rc::clone(&runs);
        session.schedule_restyle(move || runs.set(runs.get() + 1));
    }
    let context = gtk::glib::MainContext::default();
    for _ in 0..100 {
        if runs.get() > 0 {
            break;
        }
        let _ = context.iteration(false);
    }
    assert_eq!(runs.get(), 1);
    let _ = context.iteration(false);
    assert_eq!(runs.get(), 1);
}
