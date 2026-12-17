//! GTK adapter that resolves active theme colors and system fonts into
//! [`ReadViewStyle`] tokens for the Read view and shared capability context.
//!
//! Shared GTK palette and font probing lives in [`palette`]; this module owns
//! the Read-view style adapter and translates semantic roles into
//! `GtkTextTag` properties and CSS classes. The pure policy lives in
//! [`cartapacio::theme`].

pub(super) mod palette;
#[cfg(test)]
mod tests;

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

use palette::{pango_weight, resolve_weight, rgba_of};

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

/// Resolved emphasis treatment for the Edit view with optional true italic face.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct EmphasisTreatment {
    /// Whether a true italic/oblique Pango style should be applied.
    pub(super) italic: bool,
    /// Font weight token applied to emphasis text.
    pub(super) weight: TextWeight,
    /// Semantic ink role applied to emphasis text.
    pub(super) ink: InkRole,
}

/// Selects true italic emphasis or the Read-view medium/secondary fallback.
///
/// The Edit view uses a real italic face only when the active monospace family
/// provides a non-synthesized italic or designed oblique face. Otherwise it
/// reuses the Read view's medium-weight secondary-ink policy so emphasis never
/// requests a synthesized oblique face.
pub(super) const fn editor_emphasis_treatment(italic_available: bool) -> EmphasisTreatment {
    if italic_available {
        EmphasisTreatment {
            italic: true,
            weight: TextWeight::Normal,
            ink: InkRole::Primary,
        }
    } else {
        let fallback = ReadTypography::emphasis_style(false);
        EmphasisTreatment {
            italic: false,
            weight: fallback.weight,
            ink: fallback.ink,
        }
    }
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
        let resolved = palette::resolve(view, theme);
        Self {
            typography: ReadTypography::new(resolved.body_font_size),
            palette: resolved.palette,
            font_family: resolved.font_family,
            monospace_family: resolved.monospace_family,
            semibold_available: resolved.semibold_available,
            scale: resolved.scale,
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
                tag.set_paragraph_background_rgba(None);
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
