//! Mapping rendered Read view runs onto a GTK text buffer and hit-testing links.
//!
//! [`apply_preview`] inserts rendered Markdown runs into the Read view buffer
//! and attaches `GtkTextTag`s named after each [`PreviewTag`]. Link tags encode their destination in the tag
//! name (`link:<destination>`), letting pointer and keyboard handlers recover
//! the target destination from the text iterator under the cursor without a
//! parallel link index. GTK text buffer offsets count characters, so tag
//! ranges are computed from character counts rather than UTF-8 byte lengths.

use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;
use gtk::glib::translate::IntoGlib;

use cartapacio::preview::{
    PreviewContent, PreviewDocument, PreviewElement, PreviewElementDisplay, PreviewElementKind,
    PreviewHeading, PreviewTag, SvgElement,
};
use cartapacio::svg::{RasterImage, rasterize_svg};

use super::CONTENT_MAX_WIDTH;

/// Maximum width in logical pixels for a centered block formula or diagram.
const BLOCK_MAX_WIDTH_MARGIN: f64 = 48.0;

/// Returns the link destination encoded in the first `link:` tag at a text iterator.
pub(super) fn link_destination_at_iter(iter: &gtk::TextIter) -> Option<String> {
    iter.tags().into_iter().find_map(|tag| {
        tag.name()
            .and_then(|name| name.strip_prefix("link:").map(str::to_owned))
    })
}

/// Hit-tests widget coordinates to find a link destination under the pointer.
pub(super) fn link_destination_at_position(view: &gtk::TextView, x: f64, y: f64) -> Option<String> {
    let (buffer_x, buffer_y) =
        view.window_to_buffer_coords(gtk::TextWindowType::Widget, coords(x), coords(y));
    let iter = view.iter_at_location(buffer_x, buffer_y)?;
    link_destination_at_iter(&iter)
}

/// Rounds a widget coordinate to the integer coordinates expected by GTK text lookup.
#[allow(clippy::cast_possible_truncation)]
const fn coords(value: f64) -> i32 {
    value.round() as i32
}

/// Replaces the Read view buffer's contents with rendered runs and extension elements.
///
/// Buffer offsets count Unicode scalar values rather than UTF-8 bytes, so each
/// item advances by `chars().count()`. Tags are created lazily and reused from
/// the buffer tag table across renders. Supported SVG elements are rasterized
/// into non-focusable `GtkPicture` children attached to text child anchors;
/// unsupported or failed elements show their literal fallback text without
/// disturbing surrounding tags, link hit-testing, or offsets.
///
/// Returns heading metadata with character offsets adjusted to the actual
/// rendered buffer lengths, including child-anchor placeholder characters.
pub(super) fn apply_preview(
    view: &gtk::TextView,
    document: &PreviewDocument,
) -> Vec<PreviewHeading> {
    let buffer = view.buffer();
    buffer.set_text("");
    let mut offset = 0;
    let mut actual_lengths = Vec::with_capacity(document.items.len());
    for item in &document.items {
        let actual_length = match item {
            PreviewContent::Run(run) => {
                let start_offset = offset;
                let end_offset =
                    offset + i32::try_from(run.text.chars().count()).unwrap_or(i32::MAX);
                let mut iter = buffer.iter_at_offset(start_offset);
                buffer.insert(&mut iter, &run.text);
                let start = buffer.iter_at_offset(start_offset);
                let end = buffer.iter_at_offset(end_offset);
                for tag in &run.tags {
                    let text_tag = get_or_create_tag(&buffer, tag);
                    buffer.apply_tag(&text_tag, &start, &end);
                }
                end_offset - start_offset
            }
            PreviewContent::Element(element) => {
                let length = render_element(view, &buffer, element, offset);
                offset += length;
                actual_lengths.push(length);
                continue;
            }
        };
        offset += actual_length;
        actual_lengths.push(actual_length);
    }
    adjusted_headings(document, &actual_lengths)
}

/// Renders one declarative element or its fallback text and returns its char length.
fn render_element(
    view: &gtk::TextView,
    buffer: &gtk::TextBuffer,
    element: &PreviewElement,
    offset: i32,
) -> i32 {
    if let PreviewElementKind::Svg(svg) = &element.kind {
        let scale = f64::from(view.scale_factor().max(1));
        if let Ok(raster) = rasterize_svg(&svg.svg, scale)
            && let Some(widget) = build_svg_widget(element, svg, raster)
        {
            let mut iter = buffer.iter_at_offset(offset);
            let anchor = buffer.create_child_anchor(&mut iter);
            view.add_child_at_anchor(&widget, &anchor);
            return 1;
        }
    }
    let text = element_fallback_text(element);
    let mut iter = buffer.iter_at_offset(offset);
    buffer.insert(&mut iter, text);
    i32::try_from(text.chars().count()).unwrap_or(i32::MAX)
}

/// Builds a non-focusable accessible picture widget for rendered SVG content.
fn build_svg_widget(
    element: &PreviewElement,
    svg: &SvgElement,
    raster: RasterImage,
) -> Option<gtk::Widget> {
    if raster.width == 0 || raster.height == 0 {
        return None;
    }
    let width = i32::try_from(raster.width).ok()?;
    let height = i32::try_from(raster.height).ok()?;
    let stride = usize::try_from(raster.width).ok()?.checked_mul(4)?;
    let bytes = gtk::glib::Bytes::from_owned(raster.pixels);
    let texture = gtk::gdk::MemoryTexture::new(
        width,
        height,
        gtk::gdk::MemoryFormat::R8g8b8a8,
        &bytes,
        stride,
    );
    let picture = gtk::Picture::new();
    picture.set_paintable(Some(&texture));
    picture.set_can_shrink(true);
    picture.set_content_fit(gtk::ContentFit::Contain);
    picture.set_focusable(false);
    picture.set_accessible_role(gtk::AccessibleRole::Img);
    picture.update_property(&[
        gtk::accessible::Property::Label(&element.accessible_source),
        gtk::accessible::Property::Description(&element.accessible_source),
    ]);

    let (display_width, display_height) = display_dimensions(element.display, svg);
    picture.set_size_request(ceil_i32(display_width), ceil_i32(display_height));

    if element.display == PreviewElementDisplay::BlockCentered {
        let wrapper = gtk::Box::new(gtk::Orientation::Horizontal, 0);
        wrapper.set_halign(gtk::Align::Center);
        wrapper.set_margin_top(4);
        wrapper.set_margin_bottom(4);
        wrapper.append(&picture);
        Some(wrapper.upcast())
    } else {
        picture.set_margin_start(2);
        picture.set_margin_end(2);
        picture.set_margin_top(1);
        picture.set_margin_bottom(1);
        picture.set_valign(gtk::Align::End);
        Some(picture.upcast())
    }
}

/// Computes display dimensions, scaling wide centered blocks to fit content width.
fn display_dimensions(display: PreviewElementDisplay, svg: &SvgElement) -> (f64, f64) {
    if display != PreviewElementDisplay::BlockCentered {
        return (svg.width, svg.height);
    }
    let max_width = f64::from(CONTENT_MAX_WIDTH) - BLOCK_MAX_WIDTH_MARGIN;
    if svg.width <= max_width || svg.width <= 0.0 {
        return (svg.width, svg.height);
    }
    let ratio = max_width / svg.width;
    (max_width, svg.height * ratio)
}

/// Converts a positive logical dimension to rounded GTK size-request pixels.
#[allow(clippy::cast_possible_truncation)]
fn ceil_i32(value: f64) -> i32 {
    if !value.is_finite() || value <= 0.0 {
        return 0;
    }
    value.round().clamp(0.0, f64::from(i32::MAX)) as i32
}

/// Adjusts heading offsets from model fallback lengths to actual rendered lengths.
fn adjusted_headings(document: &PreviewDocument, actual_lengths: &[i32]) -> Vec<PreviewHeading> {
    let mut item_offsets = Vec::with_capacity(document.items.len());
    let mut model_offset = 0_usize;
    let mut actual_offset = 0_usize;
    for (item, actual_length) in document.items.iter().zip(actual_lengths) {
        let model_length = PreviewDocument::item_char_len(item);
        item_offsets.push((model_offset, actual_offset, model_length));
        model_offset += model_length;
        actual_offset += usize::try_from(*actual_length).unwrap_or(0);
    }
    let mut headings = document.headings.clone();
    for heading in &mut headings {
        if let Some((model_start, actual_start, _)) =
            item_offsets
                .iter()
                .rev()
                .find(|(model_start, _, model_length)| {
                    heading.char_offset >= *model_start
                        && heading.char_offset < *model_start + *model_length
                })
        {
            heading.char_offset = *actual_start + (heading.char_offset - *model_start);
        }
    }
    headings
}

/// Finds the rendered character offset for a heading ordinal.
pub(super) fn heading_offset(headings: &[PreviewHeading], ordinal: usize) -> Option<i32> {
    headings
        .iter()
        .find(|heading| heading.ordinal == ordinal)
        .and_then(|heading| i32::try_from(heading.char_offset).ok())
}

/// Returns the text a GTK preview should show for one declarative element.
pub(super) fn element_fallback_text(element: &PreviewElement) -> &str {
    match &element.kind {
        PreviewElementKind::Unsupported | PreviewElementKind::Svg(_) => &element.fallback_text,
    }
}

/// Looks up a buffer text tag by semantic name or creates and configures it.
fn get_or_create_tag(buffer: &gtk::TextBuffer, tag: &PreviewTag) -> gtk::TextTag {
    let name = tag_name(tag);
    let table = buffer.tag_table();
    if let Some(existing) = table.lookup(&name) {
        return existing;
    }
    let text_tag = gtk::TextTag::new(Some(&name));
    configure_tag(&text_tag, tag);
    table.add(&text_tag);
    text_tag
}

/// Maps a preview tag to a stable GTK text-tag name, embedding link destinations.
fn tag_name(tag: &PreviewTag) -> String {
    match tag {
        PreviewTag::Heading(level) => format!("heading-{level}"),
        PreviewTag::Emphasis => "emphasis".to_owned(),
        PreviewTag::Strong => "strong".to_owned(),
        PreviewTag::CodeSpan => "code-span".to_owned(),
        PreviewTag::CodeBlock => "code-block".to_owned(),
        PreviewTag::BlockQuote(depth) => format!("blockquote-{depth}"),
        PreviewTag::ListMarker => "list-marker".to_owned(),
        PreviewTag::ListDepth(depth) => format!("list-depth-{depth}"),
        PreviewTag::Link { destination, .. } => format!("link:{destination}"),
        PreviewTag::ThematicBreak => "thematic-break".to_owned(),
    }
}

/// Applies Pango styling attributes for one preview tag.
fn configure_tag(tag: &gtk::TextTag, preview_tag: &PreviewTag) {
    match preview_tag {
        PreviewTag::Heading(level) => {
            tag.set_scale(heading_scale(*level));
            tag.set_weight(gtk::pango::Weight::Bold.into_glib());
            tag.set_pixels_above_lines(8);
            tag.set_pixels_below_lines(4);
        }
        PreviewTag::Emphasis => tag.set_style(gtk::pango::Style::Italic),
        PreviewTag::Strong => tag.set_weight(gtk::pango::Weight::Bold.into_glib()),
        PreviewTag::CodeSpan => tag.set_family(Some("monospace")),
        PreviewTag::CodeBlock => {
            tag.set_family(Some("monospace"));
            tag.set_left_margin(12);
        }
        PreviewTag::BlockQuote(depth) | PreviewTag::ListDepth(depth) => {
            tag.set_left_margin(scaled_margin(*depth));
        }
        PreviewTag::Link { .. } => tag.set_underline(gtk::pango::Underline::Single),
        PreviewTag::ListMarker | PreviewTag::ThematicBreak => {}
    }
}

/// Computes left indentation in pixels from a quote or list nesting depth.
fn scaled_margin(depth: usize) -> i32 {
    i32::try_from(depth).unwrap_or(i32::MAX).saturating_mul(18)
}

/// Returns the relative Pango font scale for a Markdown heading level.
const fn heading_scale(level: u8) -> f64 {
    match level {
        1 => 1.6,
        2 => 1.4,
        3 => 1.25,
        4 => 1.1,
        5 => 1.05,
        _ => 1.0,
    }
}

#[cfg(test)]
mod tests {
    use super::{adjusted_headings, display_dimensions, element_fallback_text, heading_offset};
    use cartapacio::preview::{
        PreviewContent, PreviewDocument, PreviewElement, PreviewElementDisplay, PreviewElementKind,
        PreviewHeading, PreviewRun, SvgElement,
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
}
