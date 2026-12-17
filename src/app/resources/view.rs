//! Grid tiles, list rows, thumbnails, and display helpers for resources.

use std::fs;
use std::path::Path;
use std::rc::Weak;

use adw::prelude::*;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::document::svg::rasterize_svg;
use cartapacio::notebook::resources::is_supported_image;

use crate::app::ShellUi;
use crate::app::set_accessible_label;

/// Maximum image file size decoded for a resource thumbnail.
const MAX_THUMBNAIL_BYTES: u64 = 32 * 1024 * 1024;
/// Thumbnail edge in logical pixels for grid tiles.
const GRID_THUMBNAIL_SIZE: i32 = 96;
/// Thumbnail edge in logical pixels for list rows.
const LIST_THUMBNAIL_SIZE: i32 = 40;

/// Returns the display kind label for one resource asset.
pub(super) fn resource_kind(relative: &Path) -> &'static str {
    if is_supported_image(relative) {
        "Image"
    } else {
        "File"
    }
}

/// Formats a byte count into a compact human-readable size string.
#[allow(clippy::cast_precision_loss)]
pub(super) fn format_size(bytes: u64) -> String {
    const UNITS: [&str; 4] = ["B", "KB", "MB", "GB"];
    if bytes < 1024 {
        return format!("{bytes} B");
    }
    let mut value = bytes as f64;
    let mut unit = 0_usize;
    while value >= 1024.0 && unit + 1 < UNITS.len() {
        value /= 1024.0;
        unit += 1;
    }
    if value >= 10.0 {
        format!("{value:.0} {}", UNITS[unit])
    } else {
        format!("{value:.1} {}", UNITS[unit])
    }
}

/// Builds the secondary list-row summary combining kind and formatted size.
pub(super) fn resource_summary(relative: &Path, size_bytes: u64) -> String {
    format!("{} · {}", resource_kind(relative), format_size(size_bytes))
}

/// Builds one grid tile with thumbnail or symbolic icon and wrapped path label.
pub(super) fn build_grid_tile(
    root: &Path,
    page_base: &Path,
    relative: &Path,
    ui: &Weak<ShellUi>,
) -> gtk::Widget {
    let full = root.join(page_base).join(relative);
    let tile = gtk::Box::new(gtk::Orientation::Vertical, 6);
    tile.set_margin_start(6);
    tile.set_margin_end(6);
    tile.set_margin_top(6);
    tile.set_margin_bottom(6);
    tile.set_tooltip_text(Some(&relative.display().to_string()));
    let accessible = format!("Open {}", relative.display());
    set_accessible_label(&tile, &accessible);

    let thumbnail = build_thumbnail(&full, relative, GRID_THUMBNAIL_SIZE);
    thumbnail.set_halign(gtk::Align::Center);
    tile.append(&thumbnail);

    let label = gtk::Label::builder()
        .label(relative.display().to_string())
        .xalign(0.5)
        .justify(gtk::Justification::Center)
        .wrap(true)
        .wrap_mode(gtk::pango::WrapMode::WordChar)
        .max_width_chars(18)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .lines(2)
        .build();
    tile.append(&label);
    attach_tile_actions(&tile, relative, ui);
    tile.upcast()
}

/// Builds one list row with a compact thumbnail/icon, path, kind, and size.
pub(super) fn build_list_row(
    root: &Path,
    page_base: &Path,
    relative: &Path,
    ui: &Weak<ShellUi>,
) -> gtk::ListBoxRow {
    let full = root.join(page_base).join(relative);
    let row = gtk::ListBoxRow::new();
    row.set_activatable(true);
    row.set_selectable(true);
    let accessible = format!("Open {}", relative.display());
    set_accessible_label(&row, &accessible);

    let container = gtk::Box::new(gtk::Orientation::Horizontal, 12);
    container.set_margin_start(12);
    container.set_margin_end(12);
    container.set_margin_top(8);
    container.set_margin_bottom(8);

    let thumbnail = build_thumbnail(&full, relative, LIST_THUMBNAIL_SIZE);
    thumbnail.set_valign(gtk::Align::Center);
    container.append(&thumbnail);

    let text_box = gtk::Box::new(gtk::Orientation::Vertical, 2);
    text_box.set_valign(gtk::Align::Center);
    text_box.set_hexpand(true);
    let title = gtk::Label::builder()
        .label(relative.display().to_string())
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::Middle)
        .build();
    let size = fs::symlink_metadata(&full)
        .ok()
        .filter(std::fs::Metadata::is_file)
        .map_or(0, |metadata| metadata.len());
    let summary = gtk::Label::builder()
        .label(resource_summary(relative, size))
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    summary.add_css_class("caption");
    summary.add_css_class("dim-label");
    text_box.append(&title);
    text_box.append(&summary);
    container.append(&text_box);
    row.set_child(Some(&container));
    attach_list_actions(&row, relative, ui);
    row
}

/// Builds a thumbnail picture for supported images or a symbolic fallback icon.
pub(super) fn build_thumbnail(full: &Path, relative: &Path, size: i32) -> gtk::Widget {
    if let Some(picture) = load_image_picture(full, relative, size) {
        return picture.upcast();
    }
    let icon = gtk::Image::from_icon_name("text-x-generic-symbolic");
    icon.set_pixel_size(size / 2);
    icon.set_valign(gtk::Align::Center);
    icon.set_halign(gtk::Align::Center);
    icon.set_accessible_role(gtk::AccessibleRole::Presentation);
    icon.set_size_request(size, size);
    icon.upcast()
}

/// Loads a bounded raster or SVG thumbnail into a non-focusable picture widget.
fn load_image_picture(full: &Path, relative: &Path, size: i32) -> Option<gtk::Picture> {
    if !is_supported_image(relative) {
        return None;
    }
    let metadata = fs::symlink_metadata(full).ok()?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_THUMBNAIL_BYTES
    {
        return None;
    }
    let picture = gtk::Picture::new();
    if relative
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("svg"))
    {
        let svg = fs::read_to_string(full).ok()?;
        let raster = rasterize_svg(&svg, 1.0).ok()?;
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
        picture.set_paintable(Some(&texture));
    } else {
        let texture = gtk::gdk::Texture::from_filename(full).ok()?;
        picture.set_paintable(Some(&texture));
    }
    picture.set_can_shrink(true);
    picture.set_content_fit(gtk::ContentFit::Contain);
    picture.set_size_request(size, size);
    picture.set_focusable(false);
    picture.set_accessible_role(gtk::AccessibleRole::Presentation);
    picture.set_valign(gtk::Align::Center);
    picture.set_halign(gtk::Align::Center);
    Some(picture)
}

/// Attaches pointer and keyboard context-menu affordances to a grid tile.
fn attach_tile_actions(tile: &gtk::Box, relative: &Path, ui: &Weak<ShellUi>) {
    let click = gtk::GestureClick::new();
    click.set_button(3);
    let relative_click = relative.to_path_buf();
    let ui_click = Weak::clone(ui);
    let anchor = tile.clone();
    click.connect_pressed(move |_, _, _, _| {
        super::show_resource_context_menu(anchor.upcast_ref(), &relative_click, &ui_click);
    });
    tile.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let relative_keys = relative.to_path_buf();
    let ui_keys = Weak::clone(ui);
    let anchor_keys = tile.clone();
    keys.connect_key_pressed(move |_, key, _, state| {
        if super::super::connections::is_context_menu_key(key, state) {
            super::show_resource_context_menu(anchor_keys.upcast_ref(), &relative_keys, &ui_keys);
            gtk::glib::Propagation::Stop
        } else {
            gtk::glib::Propagation::Proceed
        }
    });
    tile.add_controller(keys);
}

/// Attaches pointer and keyboard context-menu affordances to a list row.
fn attach_list_actions(row: &gtk::ListBoxRow, relative: &Path, ui: &Weak<ShellUi>) {
    let click = gtk::GestureClick::new();
    click.set_button(3);
    let relative_click = relative.to_path_buf();
    let ui_click = Weak::clone(ui);
    let anchor = row.clone();
    click.connect_pressed(move |_, _, _, _| {
        super::show_resource_context_menu(anchor.upcast_ref(), &relative_click, &ui_click);
    });
    row.add_controller(click);

    let keys = gtk::EventControllerKey::new();
    let relative_keys = relative.to_path_buf();
    let ui_keys = Weak::clone(ui);
    let anchor_keys = row.clone();
    keys.connect_key_pressed(move |_, key, _, state| {
        if super::super::connections::is_context_menu_key(key, state) {
            super::show_resource_context_menu(anchor_keys.upcast_ref(), &relative_keys, &ui_keys);
            gtk::glib::Propagation::Stop
        } else {
            gtk::glib::Propagation::Proceed
        }
    });
    row.add_controller(keys);
}
