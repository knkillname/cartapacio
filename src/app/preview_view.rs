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
    PreviewContent, PreviewDocument, PreviewElement, PreviewElementKind, PreviewTag,
};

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
/// the buffer tag table across renders. Unsupported declarative elements are
/// rendered as their literal fallback text without disturbing surrounding tags,
/// link hit-testing, or offsets.
pub(super) fn apply_preview(view: &gtk::TextView, document: &PreviewDocument) {
    let buffer = view.buffer();
    buffer.set_text("");
    let mut offset = 0;
    for item in &document.items {
        match item {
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
                offset = end_offset;
            }
            PreviewContent::Element(_element) => {
                let text = item_text(item);
                let start_offset = offset;
                let end_offset = offset + i32::try_from(text.chars().count()).unwrap_or(i32::MAX);
                let mut iter = buffer.iter_at_offset(start_offset);
                buffer.insert(&mut iter, text);
                offset = end_offset;
            }
        }
    }
}

/// Returns the text a GTK preview should show for one preview content item.
fn item_text(item: &PreviewContent) -> &str {
    match item {
        PreviewContent::Run(run) => &run.text,
        PreviewContent::Element(element) => element_fallback_text(element),
    }
}

/// Returns the text a GTK preview should show for one declarative element.
pub(super) fn element_fallback_text(element: &PreviewElement) -> &str {
    match element.kind {
        PreviewElementKind::Unsupported => &element.fallback_text,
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
    use super::{element_fallback_text, item_text};
    use cartapacio::preview::{
        PreviewContent, PreviewDocument, PreviewElement, PreviewElementDisplay, PreviewElementKind,
        PreviewRun,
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
            let text = item_text(item);
            rendered.push_str(text);
            offset += i32::try_from(PreviewDocument::item_char_len(item)).unwrap_or(i32::MAX);
        }
        assert_eq!(starts, vec![0, 1, 3]);
        assert_eq!(offset, 4);
        assert_eq!(rendered, "αβγδ");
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
}
