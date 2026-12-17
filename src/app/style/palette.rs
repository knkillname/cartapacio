//! Shared GTK theme color resolution and system font probing.
//!
//! Read and Edit views build their palettes and typography from the same
//! helpers so theme colors, high-contrast flattening, system families, and
//! monospace face availability stay consistent across the application.

use adw::prelude::*;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::theme::{ColorTheme, DEFAULT_BODY_FONT_SIZE, ReadPalette, Rgb, TextWeight};

/// Fallback accent color when the active theme exposes none.
const DEFAULT_ACCENT: Rgb = Rgb::new(0x35, 0x84, 0xe4);
/// Preferred installed sans-serif families used when the requested family is absent.
const FONT_FAMILY_FALLBACKS: &[&str] = &[
    "Cantarell",
    "Adwaita Sans",
    "Ubuntu Sans",
    "DejaVu Sans",
    "Liberation Sans",
    "Noto Sans",
    "Sans",
];
/// Fallback light page background.
const LIGHT_BACKGROUND: Rgb = Rgb::new(0xff, 0xff, 0xff);
/// Fallback dark page background.
const DARK_BACKGROUND: Rgb = Rgb::new(0x1d, 0x1d, 0x20);
/// Default logical screen DPI used when GTK reports no DPI.
const DEFAULT_DPI: f64 = 96.0;

/// Resolved GTK palette, font families, face probes, and scale metrics.
#[derive(Debug, Clone)]
pub(in crate::app) struct GtkStyle {
    /// Resolved semantic color palette.
    pub(in crate::app) palette: ReadPalette,
    /// Active system UI font family for body text and headings.
    pub(in crate::app) font_family: String,
    /// Active system monospace family for code and the source editor.
    pub(in crate::app) monospace_family: String,
    /// Whether the UI family exposes a semibold face.
    pub(in crate::app) semibold_available: bool,
    /// Whether the monospace family exposes a non-synthesized italic or oblique face.
    pub(in crate::app) monospace_italic_available: bool,
    /// Effective system body font size in logical pixels.
    pub(in crate::app) body_font_size: f64,
    /// Device scale factor for rasterization-sensitive capabilities.
    pub(in crate::app) scale: f64,
}

/// Resolves the active theme, font metrics, and face availability for a widget.
pub(in crate::app) fn resolve(view: &gtk::TextView, theme: ColorTheme) -> GtkStyle {
    let style_manager = adw::StyleManager::default();
    let high_contrast = style_manager.is_high_contrast();
    let settings = gtk::Settings::default();
    let dpi = settings.as_ref().map_or(DEFAULT_DPI, |settings| {
        let dpi = f64::from(settings.gtk_xft_dpi()) / 1024.0;
        if dpi.is_finite() && dpi > 0.0 {
            dpi
        } else {
            DEFAULT_DPI
        }
    });
    let document_font = style_manager.document_font_name();
    let description = gtk::pango::FontDescription::from_string(&document_font);
    let preferred_family = description
        .family()
        .map(|family| family.to_string())
        .filter(|family| !family.trim().is_empty())
        .unwrap_or_else(|| parse_font_family(&document_font));
    let font_family = resolve_available_family(view, &preferred_family);
    let body_font_size =
        body_pixels_from_description(description.size(), description.is_size_absolute(), dpi);
    let monospace_family = parse_font_family_or(&style_manager.monospace_font_name(), "Monospace");
    let semibold_available = family_has_semibold(view, &font_family);
    let monospace_italic_available = family_has_designed_italic(view, &monospace_family);
    let (foreground, background, accent) = resolve_theme_colors(view, &style_manager);
    let palette =
        ReadPalette::derive_with_theme(foreground, background, accent, high_contrast, theme);
    GtkStyle {
        palette,
        font_family,
        monospace_family,
        semibold_available,
        monospace_italic_available,
        body_font_size,
        scale: f64::from(view.scale_factor().max(1)),
    }
}

/// Returns whether a font face supplies a usable non-synthesized italic/oblique cue.
pub(super) const fn face_supports_designed_italic(
    synthesized: bool,
    style: gtk::pango::Style,
) -> bool {
    !synthesized
        && matches!(
            style,
            gtk::pango::Style::Italic | gtk::pango::Style::Oblique
        )
}

/// Resolves designed italic or oblique face availability for one family.
fn family_has_designed_italic(view: &gtk::TextView, family: &str) -> bool {
    let Some(font_family) = view
        .pango_context()
        .font_map()
        .and_then(|map| map.family(family))
    else {
        return false;
    };
    font_family
        .list_faces()
        .iter()
        .any(|face| face_supports_designed_italic(face.is_synthesized(), face.describe().style()))
}

/// Resolves semibold face availability from the active font map.
fn family_has_semibold(view: &gtk::TextView, family: &str) -> bool {
    let Some(font_family) = view
        .pango_context()
        .font_map()
        .and_then(|map| map.family(family))
    else {
        return false;
    };
    font_family.list_faces().iter().any(|face| {
        !face.is_synthesized() && face.describe().weight() == gtk::pango::Weight::Semibold
    })
}

/// Resolves active theme foreground, background, and accent colors.
///
/// GTK 4.10 deprecated `StyleContext`, but it remains the only API that can
/// look up arbitrary libadwaita named colors such as `view_bg_color`; the
/// adapter confines that deprecated call to this single helper.
#[allow(deprecated)]
fn resolve_theme_colors(
    view: &gtk::TextView,
    style_manager: &adw::StyleManager,
) -> (Rgb, Rgb, Rgb) {
    let context = view.style_context();
    let foreground = rgba_to_rgb(view.color())
        .or_else(|| context.lookup_color("view_fg_color").and_then(rgba_to_rgb));
    let foreground = foreground.unwrap_or_else(|| {
        if style_manager.is_dark() {
            Rgb::WHITE
        } else {
            Rgb::BLACK
        }
    });
    let background = context
        .lookup_color("view_bg_color")
        .and_then(rgba_to_rgb)
        .or_else(|| {
            context
                .lookup_color("theme_base_color")
                .and_then(rgba_to_rgb)
        })
        .or_else(|| {
            context
                .lookup_color("window_bg_color")
                .and_then(rgba_to_rgb)
        })
        .unwrap_or_else(|| {
            if style_manager.is_dark() {
                DARK_BACKGROUND
            } else {
                LIGHT_BACKGROUND
            }
        });
    let accent = rgba_to_rgb(style_manager.accent_color_rgba())
        .or_else(|| {
            context
                .lookup_color("accent_bg_color")
                .and_then(rgba_to_rgb)
        })
        .or_else(|| context.lookup_color("accent_color").and_then(rgba_to_rgb))
        .unwrap_or(DEFAULT_ACCENT);
    (foreground, background, accent)
}

/// Converts a GTK RGBA color to an opaque semantic RGB color.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn rgba_to_rgb(color: gtk::gdk::RGBA) -> Option<Rgb> {
    let channels = [color.red(), color.green(), color.blue()];
    if channels.iter().any(|channel| !channel.is_finite()) {
        return None;
    }
    let channel = |value: f32| -> u8 { (value.clamp(0.0, 1.0) * 255.0).round() as u8 };
    Some(Rgb::new(
        channel(color.red()),
        channel(color.green()),
        channel(color.blue()),
    ))
}

/// Converts a semantic RGB color to a GTK RGBA color.
pub(in crate::app) fn rgba_of(color: Rgb) -> gtk::gdk::RGBA {
    gtk::gdk::RGBA::new(
        f32::from(color.red) / 255.0,
        f32::from(color.green) / 255.0,
        f32::from(color.blue) / 255.0,
        1.0,
    )
}

/// Parses a system font family from a Pango font name, dropping its size suffix.
pub(super) fn parse_font_family(font_name: &str) -> String {
    parse_font_family_or(font_name, "Sans")
}

/// Parses a font family from a Pango font name with an explicit fallback.
pub(super) fn parse_font_family_or(font_name: &str, fallback: &str) -> String {
    let trimmed = font_name.trim();
    if trimmed.is_empty() {
        return fallback.to_owned();
    }
    let mut parts: Vec<&str> = trimmed.split_whitespace().collect();
    if let Some(last) = parts.last()
        && last
            .chars()
            .next()
            .is_some_and(|character| character.is_ascii_digit())
    {
        parts.pop();
    }
    let family = parts.join(" ");
    if family.is_empty() {
        fallback.to_owned()
    } else {
        family
    }
}

/// Converts a Pango description size into logical pixels with a safe fallback.
pub(super) fn body_pixels_from_description(size: i32, absolute: bool, dpi: f64) -> f64 {
    if size <= 0 {
        return DEFAULT_BODY_FONT_SIZE;
    }
    let units = f64::from(size) / f64::from(gtk::pango::SCALE);
    let pixels = if absolute {
        units
    } else {
        let dpi = if dpi.is_finite() && dpi > 0.0 {
            dpi
        } else {
            DEFAULT_DPI
        };
        units * dpi / 72.0
    };
    if pixels.is_finite() && pixels > 0.0 {
        pixels
    } else {
        DEFAULT_BODY_FONT_SIZE
    }
}

/// Resolves a requested weight when no semibold face is available.
pub(in crate::app) const fn resolve_weight(
    weight: TextWeight,
    semibold_available: bool,
) -> TextWeight {
    match weight {
        TextWeight::Semibold if !semibold_available => TextWeight::Bold,
        other => other,
    }
}

/// Maps a semantic weight token to Pango's weight enum.
pub(in crate::app) const fn pango_weight(weight: TextWeight) -> gtk::pango::Weight {
    match weight {
        TextWeight::Normal => gtk::pango::Weight::Normal,
        TextWeight::Medium => gtk::pango::Weight::Medium,
        TextWeight::Semibold => gtk::pango::Weight::Semibold,
        TextWeight::Bold => gtk::pango::Weight::Bold,
    }
}

/// Resolves the active UI family to an actually available Pango family.
///
/// Libadwaita may report a preferred family name that is aliased or absent in
/// the current font configuration. Selecting a concrete installed fallback
/// keeps rasterized capability text (such as Mermaid labels) renderable.
fn resolve_available_family(view: &gtk::TextView, preferred: &str) -> String {
    let Some(font_map) = view.pango_context().font_map() else {
        return preferred.to_owned();
    };
    let available: Vec<(String, bool)> = font_map
        .list_families()
        .iter()
        .map(|family| (family.name().to_string(), family.is_monospace()))
        .collect();
    select_available_family(preferred, &available)
}

/// Picks the preferred installed family or a stable sans-serif fallback.
pub(super) fn select_available_family(preferred: &str, available: &[(String, bool)]) -> String {
    let preferred = preferred.trim();
    if !preferred.is_empty()
        && let Some((name, _)) = available
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case(preferred))
    {
        return name.clone();
    }
    for candidate in FONT_FAMILY_FALLBACKS {
        if let Some((name, _)) = available
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case(candidate))
        {
            return name.clone();
        }
    }
    if let Some((name, _)) = available.iter().find(|(_, monospace)| !*monospace) {
        return name.clone();
    }
    if let Some((name, _)) = available.first() {
        return name.clone();
    }
    preferred.to_owned()
}
