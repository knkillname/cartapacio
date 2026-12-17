//! Safe bounded inline image resolution, asynchronous loading, and caching.

use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, TryRecvError};
use std::time::Duration;

use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::document::preview::PreviewElement;
use cartapacio::document::svg::{RasterImage, rasterize_svg};
use cartapacio::notebook::links::{LinkAction, classify_link};
use cartapacio::notebook::resources::is_supported_image;

use super::{ReadLayout, ceil_i32};

/// Maximum raster image bytes decoded for one inline image.
const MAX_RASTER_IMAGE_BYTES: u64 = 32 * 1024 * 1024;
/// Maximum SVG markup bytes decoded for one inline image.
const MAX_SVG_IMAGE_BYTES: u64 = 4 * 1024 * 1024;
/// Maximum number of decoded image textures kept in the bounded layout cache.
const MAX_IMAGE_CACHE_ENTRIES: usize = 64;

/// Notebook context needed to resolve inline image destinations safely.
#[derive(Debug, Clone, Default)]
pub struct ImageContext {
    /// Canonical notebook root when a notebook is active.
    pub root: Option<PathBuf>,
    /// Notebook-relative path of the note currently rendered.
    pub note_relative: Option<PathBuf>,
    /// Configured ignored folders excluded from image resolution.
    pub ignored_folders: Vec<PathBuf>,
}

/// Resolves a safe supported inline image destination inside the notebook.
///
/// Remote, missing, unsupported, escaping, ignored, and symlinked destinations
/// return `None` so callers render the accessible fallback text without network
/// access or loading unsafe paths.
pub fn resolve_image_asset_path(context: &ImageContext, destination: &str) -> Option<PathBuf> {
    let root = context.root.as_deref()?;
    let note_relative = context.note_relative.as_deref()?;
    let resolution = classify_link(root, note_relative, destination, &context.ignored_folders);
    match resolution.action {
        LinkAction::OpenAsset { relative_path } if is_supported_image(&relative_path) => {
            Some(root.join(relative_path))
        }
        _ => None,
    }
}

/// Builds the accessible container or loading fallback for one image asset.
pub fn build_image_asset_widget(
    element: &PreviewElement,
    destination: &str,
    alt: &str,
    title: Option<&str>,
    layout: &ReadLayout,
    image_context: &ImageContext,
) -> Option<gtk::Widget> {
    let full = resolve_image_asset_path(image_context, destination)?;
    let metadata = fs::symlink_metadata(&full).ok()?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_RASTER_IMAGE_BYTES
    {
        return None;
    }
    let accessible = if !alt.trim().is_empty() {
        alt.trim().to_owned()
    } else if let Some(title) = title.map(str::trim).filter(|title| !title.is_empty()) {
        title.to_owned()
    } else {
        element.accessible_source.clone()
    };
    let container = gtk::Box::new(gtk::Orientation::Vertical, 0);
    container.set_margin_top(4);
    container.set_margin_bottom(4);
    container.set_halign(gtk::Align::Center);
    container.set_accessible_role(gtk::AccessibleRole::Img);
    container.update_property(&[
        gtk::accessible::Property::Label(&accessible),
        gtk::accessible::Property::Description(&accessible),
    ]);
    if let Some(texture) = layout.image_cache.borrow().get(&full).cloned() {
        container.append(&build_image_picture(&texture, &accessible, layout));
        return Some(container.upcast());
    }
    let fallback_text = if element.fallback_text.trim().is_empty() {
        element.accessible_source.as_str()
    } else {
        element.fallback_text.as_str()
    };
    let fallback = gtk::Label::builder()
        .label(fallback_text)
        .wrap(true)
        .xalign(0.0)
        .hexpand(true)
        .build();
    fallback.add_css_class("dim-label");
    fallback.set_accessible_role(gtk::AccessibleRole::Presentation);
    container.append(&fallback);
    start_async_image_load(&container, full, layout.clone(), accessible);
    Some(container.upcast())
}

/// Spawns one bounded background image read and applies it on the main loop.
fn start_async_image_load(
    container: &gtk::Box,
    path: PathBuf,
    layout: ReadLayout,
    accessible: String,
) {
    let is_svg = path
        .extension()
        .and_then(OsStr::to_str)
        .is_some_and(|extension| extension.eq_ignore_ascii_case("svg"));
    let worker_path = path.clone();
    let (sender, receiver) = mpsc::channel();
    let spawn = std::thread::Builder::new()
        .name("cartapacio-image".to_owned())
        .spawn(move || {
            let loaded = if is_svg {
                read_bounded(&worker_path, MAX_SVG_IMAGE_BYTES)
                    .and_then(|bytes| String::from_utf8(bytes).map_err(|_| ()))
                    .and_then(|svg| rasterize_svg(&svg, 1.0).map_err(|_| ()))
                    .map(LoadedImage::Svg)
            } else {
                read_bounded(&worker_path, MAX_RASTER_IMAGE_BYTES).map(LoadedImage::Raster)
            };
            let _ = sender.send(loaded);
        });
    if spawn.is_err() {
        return;
    }
    let weak_container = container.downgrade();
    let cache_key = path;
    glib::timeout_add_local(Duration::from_millis(10), move || {
        match receiver.try_recv() {
            Ok(Ok(loaded)) => {
                if let Some(container) = weak_container.upgrade()
                    && let Some(texture) = decode_loaded_image(loaded)
                {
                    cache_image_texture(&layout, cache_key.clone(), texture.clone());
                    replace_container_child(
                        &container,
                        &build_image_picture(&texture, &accessible, &layout),
                    );
                }
                glib::ControlFlow::Break
            }
            Ok(Err(())) | Err(TryRecvError::Disconnected) => glib::ControlFlow::Break,
            Err(TryRecvError::Empty) => glib::ControlFlow::Continue,
        }
    });
}

/// Bounded file read executed on the image loading worker thread.
fn read_bounded(path: &Path, max_bytes: u64) -> Result<Vec<u8>, ()> {
    let metadata = fs::symlink_metadata(path).map_err(|_| ())?;
    if metadata.file_type().is_symlink() || !metadata.is_file() || metadata.len() > max_bytes {
        return Err(());
    }
    fs::read(path).map_err(|_| ())
}

/// Decoded image bytes transferred from the worker to the GTK main thread.
enum LoadedImage {
    /// Raster bytes decoded by GDK loaders (PNG, JPEG, GIF, WebP).
    Raster(Vec<u8>),
    /// SVG rasterized through the shared bounded rasterizer.
    Svg(RasterImage),
}

/// Converts loaded image data into a GDK texture on the main thread.
fn decode_loaded_image(image: LoadedImage) -> Option<gtk::gdk::Texture> {
    match image {
        LoadedImage::Raster(bytes) => {
            let bytes = glib::Bytes::from_owned(bytes);
            gtk::gdk::Texture::from_bytes(&bytes).ok()
        }
        LoadedImage::Svg(raster) => {
            if raster.width == 0 || raster.height == 0 || raster.pixels.is_empty() {
                return None;
            }
            let width = i32::try_from(raster.width).ok()?;
            let height = i32::try_from(raster.height).ok()?;
            let stride = usize::try_from(raster.width).ok()?.checked_mul(4)?;
            if raster.pixels.len() < stride.checked_mul(usize::try_from(raster.height).ok()?)? {
                return None;
            }
            let bytes = glib::Bytes::from_owned(raster.pixels);
            let texture = gtk::gdk::MemoryTexture::new(
                width,
                height,
                gtk::gdk::MemoryFormat::R8g8b8a8,
                &bytes,
                stride,
            );
            Some(texture.upcast())
        }
    }
}

/// Fits image pixel dimensions within the available reading width.
pub fn fit_image_display_size(pixel_width: u32, pixel_height: u32, max_width: i32) -> (i32, i32) {
    if pixel_width == 0 || pixel_height == 0 {
        return (1, 1);
    }
    let width = f64::from(pixel_width);
    let height = f64::from(pixel_height);
    let limit = f64::from(max_width.max(1));
    let scale = (limit / width).min(1.0);
    (
        ceil_i32(width * scale).max(1),
        ceil_i32(height * scale).max(1),
    )
}

/// Builds an accessible picture that resizes with the available reading width.
fn build_image_picture(
    texture: &gtk::gdk::Texture,
    accessible: &str,
    layout: &ReadLayout,
) -> gtk::Widget {
    let pixel_width = u32::try_from(texture.width()).unwrap_or(0);
    let pixel_height = u32::try_from(texture.height()).unwrap_or(0);
    let picture = gtk::Picture::new();
    picture.set_paintable(Some(texture));
    picture.set_can_shrink(true);
    picture.set_content_fit(gtk::ContentFit::Contain);
    picture.set_halign(gtk::Align::Center);
    picture.set_valign(gtk::Align::Center);
    picture.set_focusable(false);
    picture.set_accessible_role(gtk::AccessibleRole::Img);
    picture.update_property(&[
        gtk::accessible::Property::Label(accessible),
        gtk::accessible::Property::Description(accessible),
    ]);
    layout.register_image(&picture, pixel_width, pixel_height);
    picture.upcast()
}

/// Replaces container contents while keeping fallback text until load completes.
fn replace_container_child(container: &gtk::Box, widget: &gtk::Widget) {
    while let Some(child) = container.first_child() {
        container.remove(&child);
    }
    container.append(widget);
}

/// Inserts a decoded texture into the bounded layout cache.
fn cache_image_texture(layout: &ReadLayout, path: PathBuf, texture: gtk::gdk::Texture) {
    let mut cache = layout.image_cache.borrow_mut();
    if cache.len() >= MAX_IMAGE_CACHE_ENTRIES && !cache.contains_key(&path) {
        cache.clear();
    }
    cache.insert(path, texture);
}
