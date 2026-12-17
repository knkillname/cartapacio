//! GTK text-buffer tag adapter for Edit-view source styling.
//!
//! The adapter converts UTF-8 byte ranges from [`SourceDocument`] into GTK
//! character offsets in one linear pass, creates and configures a fixed set of
//! managed tags named with the `source-` prefix, and removes/reapplies only
//! those tags. It never replaces buffer text, so buffer contents, undo history,
//! cursor, selection, and scroll position are preserved.

use std::collections::HashMap;

use gtk::prelude::*;
use gtk4 as gtk;

use cartapacio::document::source::{SourceDocument, SourceTag};

use crate::app::code_background::{CodeBackgroundRange, set_code_block_backgrounds};

use super::style::{BASE_TAG_NAME, EditorStyle, managed_roles, priority_for, tag_name};

/// One planned tag application in GTK character offsets.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct TagApplication {
    /// Fixed managed tag name.
    pub(super) name: String,
    /// Inclusive GTK character start offset.
    pub(super) start: usize,
    /// Exclusive GTK character end offset.
    pub(super) end: usize,
}

/// Managed buffer tags created and configured for one styling pass.
struct ManagedTags {
    /// Base monospace tag applied across the whole buffer.
    base: gtk::TextTag,
    /// Semantic role tags keyed by fixed tag name.
    roles: HashMap<String, gtk::TextTag>,
}

/// Applies source styling runs to a text view without replacing its text.
pub(in crate::app) fn apply_source_document(
    view: &gtk::TextView,
    document: &SourceDocument,
    style: &EditorStyle,
) {
    debug_assert!(style.scale_factor() > 0.0);
    let buffer = view.buffer();
    let text = buffer
        .text(&buffer.start_iter(), &buffer.end_iter(), true)
        .to_string();
    let applications = plan_tag_applications(&text, document);
    let code_ranges = code_block_char_ranges(&text, document);
    let tags = prepare_managed_tags(&buffer, style);
    if buffer.char_count() > 0 {
        let start = buffer.start_iter();
        let end = buffer.end_iter();
        buffer.apply_tag(&tags.base, &start, &end);
        let max_offset = end.offset();
        for application in applications {
            let Some(tag) = tags.roles.get(&application.name) else {
                continue;
            };
            let start = clamp_char_offset(application.start, max_offset);
            let end = clamp_char_offset(application.end, max_offset);
            if start >= end {
                continue;
            }
            let start_iter = buffer.iter_at_offset(start);
            let end_iter = buffer.iter_at_offset(end);
            buffer.apply_tag(tag, &start_iter, &end_iter);
        }
    }
    set_code_block_backgrounds(
        view,
        code_ranges,
        style.palette.code_block_surface,
        f64::from(view.left_margin()),
        f64::from(view.right_margin()),
    );
}

/// Builds the managed tag table, clears prior tags, and configures every role.
fn prepare_managed_tags(buffer: &gtk::TextBuffer, style: &EditorStyle) -> ManagedTags {
    let table = buffer.tag_table();
    let base = get_or_create_tag(&table, BASE_TAG_NAME);
    let roles: Vec<(SourceTag, String, gtk::TextTag)> = managed_roles()
        .into_iter()
        .map(|role| {
            let name = tag_name(role);
            let tag = get_or_create_tag(&table, &name);
            (role, name, tag)
        })
        .collect();
    let start = buffer.start_iter();
    let end = buffer.end_iter();
    buffer.remove_tag(&base, &start, &end);
    for (_, _, tag) in &roles {
        buffer.remove_tag(tag, &start, &end);
    }
    style.configure_base_tag(&base);
    let mut priorities = vec![(0, BASE_TAG_NAME.to_owned(), base.clone())];
    let mut role_tags = HashMap::with_capacity(roles.len());
    for (role, name, tag) in roles {
        style.configure_tag(&tag, role);
        priorities.push((priority_for(role), name.clone(), tag.clone()));
        role_tags.insert(name, tag);
    }
    priorities.sort_by(|left, right| left.0.cmp(&right.0).then_with(|| left.1.cmp(&right.1)));
    for (rank, (_, _, tag)) in priorities.into_iter().enumerate() {
        tag.set_priority(i32::try_from(rank).unwrap_or(i32::MAX));
    }
    ManagedTags {
        base,
        roles: role_tags,
    }
}

/// Looks up a managed tag in the buffer table or adds it when first needed.
fn get_or_create_tag(table: &gtk::TextTagTable, name: &str) -> gtk::TextTag {
    if let Some(existing) = table.lookup(name) {
        return existing;
    }
    let tag = gtk::TextTag::new(Some(name));
    table.add(&tag);
    tag
}

/// Converts sorted UTF-8 byte boundaries to GTK character offsets linearly.
///
/// Offsets beyond the end of `text` or inside a multibyte scalar are clamped
/// to the next valid character boundary, keeping tag application safe against
/// stale or truncated offsets.
pub(super) fn map_byte_offsets(text: &str, boundaries: &[usize]) -> Vec<usize> {
    let mut mapped = vec![0; boundaries.len()];
    let mut boundary_index = 0;
    let mut char_index = 0;
    for (byte_index, _) in text.char_indices() {
        while boundary_index < boundaries.len() && boundaries[boundary_index] <= byte_index {
            mapped[boundary_index] = char_index;
            boundary_index += 1;
        }
        char_index += 1;
    }
    while boundary_index < boundaries.len() {
        mapped[boundary_index] = char_index;
        boundary_index += 1;
    }
    mapped
}

/// Converts a GTK character offset into a UTF-8 byte offset.
pub(super) fn byte_offset_for_char(text: &str, char_offset: usize) -> usize {
    text.char_indices()
        .nth(char_offset)
        .map_or(text.len(), |(byte, _)| byte)
}

/// Plans tag applications in GTK character coordinates for one source document.
pub(super) fn plan_tag_applications(text: &str, document: &SourceDocument) -> Vec<TagApplication> {
    let mut boundaries: Vec<usize> = document
        .runs
        .iter()
        .flat_map(|run| [run.start, run.end])
        .collect();
    boundaries.sort_unstable();
    boundaries.dedup();
    if boundaries.is_empty() {
        return Vec::new();
    }
    let mapped = map_byte_offsets(text, &boundaries);
    let mut applications = Vec::new();
    for run in &document.runs {
        let Ok(start_index) = boundaries.binary_search(&run.start) else {
            continue;
        };
        let Ok(end_index) = boundaries.binary_search(&run.end) else {
            continue;
        };
        let start = mapped[start_index];
        let end = mapped[end_index];
        if start >= end {
            continue;
        }
        for tag in &run.tags {
            applications.push(TagApplication {
                name: tag_name(*tag),
                start,
                end,
            });
        }
    }
    applications
}

/// Returns continuous character ranges for code blocks, including fence lines.
pub(super) fn code_block_char_ranges(
    text: &str,
    document: &SourceDocument,
) -> Vec<CodeBackgroundRange> {
    let mut byte_ranges: Vec<(usize, usize)> = Vec::new();
    for run in &document.runs {
        if !run.tags.contains(&SourceTag::CodeBlock) {
            continue;
        }
        if let Some(last) = byte_ranges.last_mut()
            && run.start <= last.1
        {
            last.1 = last.1.max(run.end);
            continue;
        }
        byte_ranges.push((run.start, run.end));
    }
    if byte_ranges.is_empty() {
        return Vec::new();
    }
    let mut boundaries: Vec<usize> = byte_ranges
        .iter()
        .flat_map(|(start, end)| [*start, *end])
        .collect();
    boundaries.sort_unstable();
    boundaries.dedup();
    let mapped = map_byte_offsets(text, &boundaries);
    let mut ranges = Vec::with_capacity(byte_ranges.len());
    for (start_byte, end_byte) in byte_ranges {
        let Ok(start_index) = boundaries.binary_search(&start_byte) else {
            continue;
        };
        let Ok(end_index) = boundaries.binary_search(&end_byte) else {
            continue;
        };
        let start = mapped[start_index];
        let end = mapped[end_index];
        if start < end {
            ranges.push(CodeBackgroundRange { start, end });
        }
    }
    ranges
}

/// Clamps a character offset into the valid GTK buffer range.
fn clamp_char_offset(offset: usize, max_offset: i32) -> i32 {
    i32::try_from(offset)
        .unwrap_or(i32::MAX)
        .clamp(0, max_offset)
}
