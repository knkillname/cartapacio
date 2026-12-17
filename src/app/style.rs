//! GTK adapter that resolves active theme colors and system fonts into
//! [`ReadViewStyle`] tokens for the Read view and shared capability context.
//!
//! The pure policy lives in [`cartapacio::theme`]; this module is the only
//! place that reads GTK/libadwaita style settings and translates semantic roles
//! into `GtkTextTag` properties and CSS classes.

use std::cell::{Cell, RefCell};

use adw::prelude::*;
use gtk::glib::translate::IntoGlib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::document::preview::{PreviewContext, PreviewTag};
use cartapacio::theme::{
    CODE_BLOCK_SCALE, CODE_SPAN_SCALE, ColorTheme, DEFAULT_BODY_FONT_SIZE, InkRole, ReadPalette,
    ReadRole, ReadTypography, Rgb, SyntaxRole, TextWeight, ThemePolarity,
};

/// CSS class added to the Read view and rule widgets.
const READ_VIEW_CLASS: &str = "cartapacio-read-view";
/// CSS class applied to the Read view and scrolled surface for named themes.
const THEMED_SURFACE_CLASS: &str = "cartapacio-themed-surface";
/// CSS class added to compact sidebar branch disclosure buttons.
pub(super) const SIDEBAR_DISCLOSURE_CLASS: &str = "cartapacio-sidebar-disclosure";
/// CSS class added to rendered thematic rule widgets.
pub(super) const RULE_CLASS: &str = "cartapacio-rule";
/// CSS class added to rule widgets when high contrast is active.
pub(super) const RULE_CONTRAST_CLASS: &str = "contrast";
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
/// Shared application CSS declarations for the Read view and sidebar controls.
const APP_CSS: &str = r"
.cartapacio-read-view {
    line-height: 1.5;
}
.cartapacio-sidebar-disclosure {
    min-width: 24px;
    min-height: 24px;
    padding: 0;
    margin: 0;
}
.cartapacio-rule {
    min-height: 1px;
}
.cartapacio-rule.contrast {
    min-height: 2px;
}
";

thread_local! {
    static CSS_INSTALLED: Cell<bool> = const { Cell::new(false) };
    static THEMED_SURFACE_PROVIDER: RefCell<Option<gtk::CssProvider>> =
        const { RefCell::new(None) };
}

/// Concrete Read-view typography, palette, font, and scale snapshot.
#[derive(Debug, Clone)]
pub(super) struct ReadViewStyle {
    /// Semantic typography scale and spacing tokens.
    pub(super) typography: ReadTypography,
    /// Resolved semantic color palette.
    pub(super) palette: ReadPalette,
    /// Active system UI font family for body text and headings.
    pub(super) font_family: String,
    /// Active system monospace family for code.
    pub(super) monospace_family: String,
    /// Whether the UI family exposes a semibold face.
    pub(super) semibold_available: bool,
    /// Device scale factor for rasterization-sensitive capabilities.
    pub(super) scale: f64,
}

impl ReadViewStyle {
    /// Resolves the active theme, font metrics, and color theme for a
    /// Read-view widget.
    pub(super) fn resolve(view: &gtk::TextView, theme: ColorTheme) -> Self {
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
        let monospace_family =
            parse_font_family_or(&style_manager.monospace_font_name(), "Monospace");
        let semibold_available = family_has_semibold(view, &font_family);
        let (foreground, background, accent) = resolve_theme_colors(view, &style_manager);
        let palette =
            ReadPalette::derive_with_theme(foreground, background, accent, high_contrast, theme);
        let typography = ReadTypography::new(body_font_size);
        Self {
            typography,
            palette,
            font_family,
            monospace_family,
            semibold_available,
            scale: f64::from(view.scale_factor().max(1)),
        }
    }

    /// Builds the theme and typography context shared with capabilities.
    pub(super) fn preview_context(&self) -> PreviewContext {
        PreviewContext {
            foreground_color: self.palette.ink.to_hex(),
            background_color: self.palette.background.to_hex(),
            high_contrast: self.palette.high_contrast,
            scale: self.scale,
            body_font_size: self.typography.body_font_size(),
            font_family: self.font_family.clone(),
        }
    }

    /// Applies Read-view class, margins, and relative CSS styling.
    pub(super) fn apply_to_view(&self, view: &gtk::TextView) {
        apply_read_view_defaults(view);
        view.set_left_margin(self.typography.horizontal_margin());
        view.set_right_margin(self.typography.horizontal_margin());
        view.set_top_margin(self.typography.vertical_margin());
        view.set_bottom_margin(self.typography.vertical_margin());
    }

    /// Configures the shared body tag applied across the whole Read buffer.
    pub(super) fn configure_body_tag(&self, tag: &gtk::TextTag) {
        tag.set_family(Some(&self.font_family));
        tag.set_foreground_rgba(Some(&rgba_of(self.palette.ink)));
        tag.set_style(gtk::pango::Style::Normal);
        self.apply_line_height(tag);
        tag.set_pixels_above_lines(0);
        tag.set_pixels_below_lines(self.typography.paragraph_spacing());
    }

    /// Configures one semantic preview tag from the resolved tokens.
    pub(super) fn configure_tag(&self, tag: &gtk::TextTag, preview_tag: &PreviewTag) {
        if let PreviewTag::Link { state, .. } = preview_tag {
            let color = if state.is_broken() {
                self.palette.broken_link
            } else {
                self.palette.link
            };
            let underline = link_underline_style(state.is_broken());
            tag.set_foreground_rgba(Some(&rgba_of(color)));
            tag.set_underline(underline);
            tag.set_underline_rgba(Some(&rgba_of(color)));
            return;
        }
        match read_role(preview_tag) {
            ReadRole::Body => {}
            ReadRole::Heading(level) => self.configure_heading(tag, level),
            ReadRole::Emphasis => self.configure_emphasis(tag),
            ReadRole::Strong => {
                tag.set_weight(self.pango_weight(TextWeight::Bold));
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.ink)));
            }
            ReadRole::TaskMarker(checked) => {
                let color = if checked {
                    self.palette.task_checked
                } else {
                    self.palette.task_unchecked
                };
                tag.set_foreground_rgba(Some(&rgba_of(color)));
                tag.set_style(gtk::pango::Style::Normal);
            }
            ReadRole::Syntax(role) => {
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.syntax.color(role))));
                tag.set_style(gtk::pango::Style::Normal);
                if role == SyntaxRole::Keyword {
                    tag.set_weight(self.pango_weight(TextWeight::Semibold));
                }
            }
            ReadRole::CodeSpan => {
                tag.set_family(Some(&self.monospace_family));
                tag.set_scale(CODE_SPAN_SCALE);
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.ink)));
                tag.set_background_rgba(Some(&rgba_of(self.palette.code_surface)));
                tag.set_background_full_height(true);
                tag.set_style(gtk::pango::Style::Normal);
                self.apply_line_height(tag);
            }
            ReadRole::CodeBlock => {
                tag.set_family(Some(&self.monospace_family));
                tag.set_scale(CODE_BLOCK_SCALE);
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.code_block_ink)));
                tag.set_background_rgba(None);
                tag.set_background_full_height(false);
                tag.set_paragraph_background_rgba(Some(&rgba_of(self.palette.code_block_surface)));
                tag.set_style(gtk::pango::Style::Normal);
                tag.set_left_margin(self.typography.block_inset());
                tag.set_right_margin(self.typography.block_inset());
                tag.set_pixels_above_lines(0);
                tag.set_pixels_below_lines(0);
                self.apply_line_height(tag);
            }
            ReadRole::BlockQuote(depth) => {
                tag.set_left_margin(self.typography.quote_indent(depth));
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.secondary_ink)));
                self.apply_line_height(tag);
            }
            ReadRole::ListMarker => {
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.secondary_ink)));
                tag.set_weight(self.pango_weight(TextWeight::Normal));
            }
            ReadRole::ListDepth(depth) => {
                tag.set_left_margin(self.typography.list_left_margin(depth));
                tag.set_indent(-self.typography.list_hanging_indent());
                self.apply_line_height(tag);
            }
            ReadRole::Link => {
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.link)));
                tag.set_underline(gtk::pango::Underline::Single);
                tag.set_underline_rgba(Some(&rgba_of(self.palette.link)));
            }
            ReadRole::Rule => {
                tag.set_foreground_rgba(Some(&rgba_of(self.palette.rule)));
            }
        }
    }

    /// Configures heading size, weight, ink, and vertical rhythm.
    fn configure_heading(&self, tag: &gtk::TextTag, level: u8) {
        let heading = self.typography.heading_style(level);
        tag.set_family(Some(&self.font_family));
        tag.set_scale(heading.scale);
        tag.set_weight(self.pango_weight(heading.weight));
        tag.set_foreground_rgba(Some(&rgba_of(self.ink_color(heading.ink))));
        tag.set_style(gtk::pango::Style::Normal);
        tag.set_pixels_above_lines(self.typography.heading_spacing_above(level));
        tag.set_pixels_below_lines(self.typography.heading_spacing_below(level));
        self.apply_line_height(tag);
    }

    /// Configures emphasis without italic or oblique faces, per GNOME HIG.
    fn configure_emphasis(&self, tag: &gtk::TextTag) {
        let emphasis = ReadTypography::emphasis_style(false);
        tag.set_style(gtk::pango::Style::Normal);
        tag.set_weight(self.pango_weight(emphasis.weight));
        tag.set_foreground_rgba(Some(&rgba_of(self.ink_color(emphasis.ink))));
    }

    /// Applies the shared relative line height to a text tag.
    fn apply_line_height(&self, tag: &gtk::TextTag) {
        #[allow(clippy::cast_possible_truncation)]
        let line_height = self.typography.line_height() as f32;
        tag.set_line_height(line_height);
    }

    /// Resolves a semantic ink role to its concrete palette color.
    const fn ink_color(&self, role: InkRole) -> Rgb {
        self.palette.ink(role)
    }

    /// Resolves a weight token using the semibold fallback policy.
    fn pango_weight(&self, weight: TextWeight) -> i32 {
        pango_weight(resolve_weight(weight, self.semibold_available)).into_glib()
    }
}

/// Returns the Pango underline cue for available or broken link state.
///
/// Available links use a single underline; broken and pending links use the
/// error/wavy underline so state never relies on color alone, including in
/// high-contrast mode where palette colors flatten.
pub(super) const fn link_underline_style(broken: bool) -> gtk::pango::Underline {
    if broken {
        gtk::pango::Underline::Error
    } else {
        gtk::pango::Underline::Single
    }
}

/// Returns the semantic role corresponding to a preview tag.
pub(super) const fn read_role(tag: &PreviewTag) -> ReadRole {
    match tag {
        PreviewTag::Heading(level) => ReadRole::Heading(*level),
        PreviewTag::Emphasis => ReadRole::Emphasis,
        PreviewTag::Strong => ReadRole::Strong,
        PreviewTag::CodeSpan => ReadRole::CodeSpan,
        PreviewTag::CodeBlock => ReadRole::CodeBlock,
        PreviewTag::BlockQuote(depth) => ReadRole::BlockQuote(*depth),
        PreviewTag::ListMarker => ReadRole::ListMarker,
        PreviewTag::ListDepth(depth) => ReadRole::ListDepth(*depth),
        PreviewTag::Link { .. } => ReadRole::Link,
        PreviewTag::TaskMarker(checked) => ReadRole::TaskMarker(*checked),
        PreviewTag::Syntax(role) => ReadRole::Syntax(*role),
        PreviewTag::ThematicBreak => ReadRole::Rule,
    }
}

/// Maps a color theme's declared polarity to an Adwaita color scheme.
pub(super) const fn color_scheme(theme: ColorTheme) -> adw::ColorScheme {
    match theme.polarity() {
        Some(ThemePolarity::Light) => adw::ColorScheme::ForceLight,
        Some(ThemePolarity::Dark) => adw::ColorScheme::ForceDark,
        None => adw::ColorScheme::Default,
    }
}

/// Applies the app-wide Adwaita polarity for a color theme.
pub(super) fn apply_color_theme(theme: ColorTheme) {
    adw::StyleManager::default().set_color_scheme(color_scheme(theme));
}

/// Applies or removes the full-surface Read-view background for named themes.
///
/// Automatic and high-contrast modes remove the class so native Adwaita or
/// system high-contrast backgrounds show through.
pub(super) fn apply_surface_background(
    view: &gtk::TextView,
    surface: &gtk::ScrolledWindow,
    style: &ReadViewStyle,
    theme: ColorTheme,
) {
    if theme.polarity().is_some() && !style.palette.high_contrast {
        view.add_css_class(THEMED_SURFACE_CLASS);
        surface.add_css_class(THEMED_SURFACE_CLASS);
        if let Some(provider) = themed_surface_provider() {
            provider.load_from_string(&themed_surface_css(style.palette.background));
        }
    } else {
        view.remove_css_class(THEMED_SURFACE_CLASS);
        surface.remove_css_class(THEMED_SURFACE_CLASS);
    }
}

/// Builds the CSS rule that paints a themed surface color.
fn themed_surface_css(background: Rgb) -> String {
    let background = background.to_hex();
    format!(
        ".{THEMED_SURFACE_CLASS} {{ background-color: {background}; }} \
         .{THEMED_SURFACE_CLASS} text {{ background-color: {background}; }}"
    )
}

/// Returns the lazily installed CSS provider used for themed Read-view surfaces.
fn themed_surface_provider() -> Option<gtk::CssProvider> {
    THEMED_SURFACE_PROVIDER.with(|slot| {
        if let Some(provider) = slot.borrow().as_ref() {
            return Some(provider.clone());
        }
        let display = gtk::gdk::Display::default()?;
        let provider = gtk::CssProvider::new();
        gtk::style_context_add_provider_for_display(
            &display,
            &provider,
            gtk::STYLE_PROVIDER_PRIORITY_APPLICATION,
        );
        *slot.borrow_mut() = Some(provider.clone());
        Some(provider)
    })
}

/// Adds the Read-view CSS class and installs the shared CSS provider once.
pub(super) fn apply_read_view_defaults(view: &gtk::TextView) {
    view.add_css_class(READ_VIEW_CLASS);
    install_css();
    view.set_left_margin(ReadTypography::new(DEFAULT_BODY_FONT_SIZE).horizontal_margin());
    view.set_right_margin(ReadTypography::new(DEFAULT_BODY_FONT_SIZE).horizontal_margin());
    view.set_top_margin(ReadTypography::new(DEFAULT_BODY_FONT_SIZE).vertical_margin());
    view.set_bottom_margin(ReadTypography::new(DEFAULT_BODY_FONT_SIZE).vertical_margin());
}

/// Installs the Read-view CSS provider on the default display once.
pub(super) fn install_css() {
    if CSS_INSTALLED.with(|installed| installed.replace(true)) {
        return;
    }
    let Some(display) = gtk::gdk::Display::default() else {
        CSS_INSTALLED.with(|installed| installed.set(false));
        return;
    };
    let provider = gtk::CssProvider::new();
    provider.load_from_string(APP_CSS);
    gtk::style_context_add_provider_for_display(
        &display,
        &provider,
        gtk::STYLE_PROVIDER_PRIORITY_APPLICATION,
    );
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
pub(super) const fn resolve_weight(weight: TextWeight, semibold_available: bool) -> TextWeight {
    match weight {
        TextWeight::Semibold if !semibold_available => TextWeight::Bold,
        other => other,
    }
}

/// Maps a semantic weight token to Pango's weight enum.
const fn pango_weight(weight: TextWeight) -> gtk::pango::Weight {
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
fn rgba_of(color: Rgb) -> gtk::gdk::RGBA {
    gtk::gdk::RGBA::new(
        f32::from(color.red) / 255.0,
        f32::from(color.green) / 255.0,
        f32::from(color.blue) / 255.0,
        1.0,
    )
}

#[cfg(test)]
mod tests {
    use cartapacio::document::preview::PreviewTag;
    use cartapacio::theme::{
        COLOR_THEMES, ColorTheme, DEFAULT_BODY_FONT_SIZE, ReadRole, Rgb, SyntaxRole, TextWeight,
        ThemePolarity,
    };

    use super::{
        body_pixels_from_description, color_scheme, link_underline_style, parse_font_family,
        parse_font_family_or, read_role, resolve_weight, select_available_family,
        themed_surface_css,
    };

    #[test]
    fn font_family_parsing_drops_size_and_keeps_multiword_names() {
        assert_eq!(parse_font_family("Cantarell 11"), "Cantarell");
        assert_eq!(parse_font_family("Fira Sans 12.5"), "Fira Sans");
        assert_eq!(parse_font_family("Adwaita Sans"), "Adwaita Sans");
        assert_eq!(parse_font_family("  "), "Sans");
        assert_eq!(parse_font_family("11"), "Sans");
        assert_eq!(parse_font_family_or("", "Monospace"), "Monospace");
    }

    #[test]
    fn body_font_size_conversion_handles_points_pixels_dpi_and_fallback() {
        let points = 11 * gtk4::pango::SCALE;
        let pixels = body_pixels_from_description(points, false, 96.0);
        assert!((pixels - 11.0 * 96.0 / 72.0).abs() < 0.001);
        let absolute = 18 * gtk4::pango::SCALE;
        assert!((body_pixels_from_description(absolute, true, 96.0) - 18.0).abs() < 0.001);
        assert_eq!(
            body_pixels_from_description(0, false, 96.0),
            DEFAULT_BODY_FONT_SIZE
        );
        assert_eq!(
            body_pixels_from_description(points, false, f64::NAN),
            11.0 * 96.0 / 72.0
        );
    }

    #[test]
    fn weight_resolution_falls_back_from_missing_semibold_to_bold() {
        assert_eq!(
            resolve_weight(TextWeight::Semibold, true),
            TextWeight::Semibold
        );
        assert_eq!(
            resolve_weight(TextWeight::Semibold, false),
            TextWeight::Bold
        );
        assert_eq!(
            resolve_weight(TextWeight::Medium, false),
            TextWeight::Medium
        );
        assert_eq!(resolve_weight(TextWeight::Bold, false), TextWeight::Bold);
    }

    #[test]
    fn installed_family_selection_prefers_requested_then_stable_sans_fallbacks() {
        let available = vec![
            ("DejaVu Sans Mono".to_owned(), true),
            ("DejaVu Sans".to_owned(), false),
            ("Cantarell".to_owned(), false),
        ];
        assert_eq!(
            select_available_family("cantarell", &available),
            "Cantarell"
        );
        assert_eq!(select_available_family("Missing", &available), "Cantarell");
        let only_dejavu = available[..2].to_vec();
        assert_eq!(
            select_available_family("Missing", &only_dejavu),
            "DejaVu Sans"
        );
        let only_mono = vec![("DejaVu Sans Mono".to_owned(), true)];
        assert_eq!(
            select_available_family("Missing", &only_mono),
            "DejaVu Sans Mono"
        );
        assert_eq!(select_available_family("Fallback", &[]), "Fallback");
    }

    #[test]
    fn broken_links_keep_a_distinct_non_color_underline_style() {
        assert_eq!(link_underline_style(false), gtk4::pango::Underline::Single);
        assert_eq!(link_underline_style(true), gtk4::pango::Underline::Error);
        assert_ne!(link_underline_style(true), link_underline_style(false));
    }

    #[test]
    fn preview_tags_map_to_semantic_roles() {
        assert_eq!(read_role(&PreviewTag::Heading(2)), ReadRole::Heading(2));
        assert_eq!(read_role(&PreviewTag::Emphasis), ReadRole::Emphasis);
        assert_eq!(read_role(&PreviewTag::Strong), ReadRole::Strong);
        assert_eq!(read_role(&PreviewTag::CodeSpan), ReadRole::CodeSpan);
        assert_eq!(read_role(&PreviewTag::CodeBlock), ReadRole::CodeBlock);
        assert_eq!(
            read_role(&PreviewTag::BlockQuote(2)),
            ReadRole::BlockQuote(2)
        );
        assert_eq!(read_role(&PreviewTag::ListMarker), ReadRole::ListMarker);
        assert_eq!(read_role(&PreviewTag::ListDepth(1)), ReadRole::ListDepth(1));
        assert_eq!(
            read_role(&PreviewTag::Link {
                destination: "note.md".to_owned(),
                title: None,
                state: cartapacio::document::preview::LinkState::Available,
            }),
            ReadRole::Link
        );
        assert_eq!(
            read_role(&PreviewTag::TaskMarker(false)),
            ReadRole::TaskMarker(false)
        );
        assert_eq!(
            read_role(&PreviewTag::TaskMarker(true)),
            ReadRole::TaskMarker(true)
        );
        assert_eq!(
            read_role(&PreviewTag::Syntax(SyntaxRole::Keyword)),
            ReadRole::Syntax(SyntaxRole::Keyword)
        );
        assert_eq!(read_role(&PreviewTag::ThematicBreak), ReadRole::Rule);
    }

    #[test]
    fn color_theme_polarity_maps_to_adwaita_color_schemes() {
        assert_eq!(
            color_scheme(ColorTheme::Automatic),
            libadwaita::ColorScheme::Default
        );
        assert_eq!(
            color_scheme(ColorTheme::GitHubLight),
            libadwaita::ColorScheme::ForceLight
        );
        assert_eq!(
            color_scheme(ColorTheme::Monokai),
            libadwaita::ColorScheme::ForceDark
        );
        for theme in COLOR_THEMES {
            let expected = match theme.polarity() {
                Some(ThemePolarity::Light) => libadwaita::ColorScheme::ForceLight,
                Some(ThemePolarity::Dark) => libadwaita::ColorScheme::ForceDark,
                None => libadwaita::ColorScheme::Default,
            };
            assert_eq!(color_scheme(theme), expected);
        }
    }

    #[test]
    fn themed_surface_css_targets_view_and_text_nodes_with_named_background() {
        let css = themed_surface_css(Rgb::new(0x27, 0x28, 0x22));
        assert!(css.contains(".cartapacio-themed-surface"));
        assert!(css.contains(".cartapacio-themed-surface text"));
        assert!(css.contains("background-color: #272822"));
    }
}
