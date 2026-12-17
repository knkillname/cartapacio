//! Read-view link hit-testing, labels, and accessible descriptions.

use cartapacio::i18n::tf;
use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

/// Link destination and presentation state recovered from GTK text tags.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkHit {
    /// Destination encoded by the preview link tag.
    pub destination: String,
    /// Rendered link label text for draft title fallback.
    pub label: String,
    /// Whether the link carries broken-link presentation.
    pub broken: bool,
}

impl LinkHit {
    /// Returns the hover tooltip text identifying destination and broken state.
    pub fn tooltip_text(&self) -> String {
        if self.broken {
            tf("%1$s — broken link", &[&self.destination])
        } else {
            self.destination.clone()
        }
    }

    /// Returns the accessible description identifying destination and state.
    pub fn accessible_description(&self) -> String {
        if self.broken {
            tf("Broken link to %1$s", &[&self.destination])
        } else {
            tf("Link to %1$s", &[&self.destination])
        }
    }
}

/// Returns the link destination, label, and state encoded at an iterator.
pub fn link_at_iter(iter: &gtk::TextIter) -> Option<LinkHit> {
    iter.tags().into_iter().find_map(|tag| {
        let name = tag.name()?;
        let (destination, broken) = if let Some(destination) = name.strip_prefix("link:") {
            (destination.to_owned(), false)
        } else {
            let destination = name.strip_prefix("broken-link:")?;
            (destination.to_owned(), true)
        };
        Some(LinkHit {
            destination,
            label: link_label_at(iter, &tag),
            broken,
        })
    })
}

/// Extracts the contiguous rendered text carrying one link tag around an iterator.
fn link_label_at(iter: &gtk::TextIter, tag: &gtk::TextTag) -> String {
    let buffer = iter.buffer();
    let offset = iter.offset();
    let mut start = offset;
    while start > 0 {
        let candidate = buffer.iter_at_offset(start - 1);
        if candidate.has_tag(tag) {
            start -= 1;
        } else {
            break;
        }
    }
    let mut end = offset;
    let max_offset = buffer.end_iter().offset();
    while end < max_offset {
        let candidate = buffer.iter_at_offset(end);
        if candidate.has_tag(tag) {
            end += 1;
        } else {
            break;
        }
    }
    if start >= end {
        return String::new();
    }
    buffer
        .text(
            &buffer.iter_at_offset(start),
            &buffer.iter_at_offset(end),
            true,
        )
        .to_string()
}

/// Converts widget coordinates to the character offset under the pointer.
pub fn char_offset_at_position(view: &gtk::TextView, x: f64, y: f64) -> Option<i32> {
    let (buffer_x, buffer_y) =
        view.window_to_buffer_coords(gtk::TextWindowType::Widget, coords(x), coords(y));
    view.iter_at_location(buffer_x, buffer_y)
        .map(|iter| iter.offset())
}

/// Hit-tests widget coordinates to find a link and its state under the pointer.
pub fn link_at_position(view: &gtk::TextView, x: f64, y: f64) -> Option<LinkHit> {
    let (buffer_x, buffer_y) =
        view.window_to_buffer_coords(gtk::TextWindowType::Widget, coords(x), coords(y));
    let iter = view.iter_at_location(buffer_x, buffer_y)?;
    link_at_iter(&iter)
}

/// Hit-tests widget coordinates to find a link destination under the pointer.
pub fn link_destination_at_position(view: &gtk::TextView, x: f64, y: f64) -> Option<String> {
    link_at_position(view, x, y).map(|hit| hit.destination)
}

/// Rounds a widget coordinate to the integer coordinates expected by GTK text lookup.
#[allow(clippy::cast_possible_truncation)]
pub const fn coords(value: f64) -> i32 {
    value.round() as i32
}
