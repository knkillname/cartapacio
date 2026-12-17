//! GTK tag style mapping for raw Markdown source in the Edit view.
//!
//! [`EditorStyle`] resolves the active semantic palette, monospace family,
//! face availability, scale, and high-contrast state through the shared GTK
//! style resolver, then maps every [`SourceTag`] role to one fixed named
//! `GtkTextTag`. The editor keeps one stable monospace size and line height:
//! headings differ by weight and color rather than scale, markers stay subdued
//! at the highest priority, and high-contrast mode adds non-color cues for
//! emphasis, code, links, task markers, and syntax tokens.
//!
//! Tag properties are computed as pure data before being applied to a
//! `GtkTextTag`, so configuration policy can be unit tested without GTK
//! widget state.

use gtk::glib::translate::IntoGlib;
use gtk::prelude::*;
use gtk4 as gtk;

use cartapacio::document::source::SourceTag;
use cartapacio::theme::{
    ColorTheme, DEFAULT_BODY_FONT_SIZE, ReadPalette, ReadTypography, Rgb, SyntaxRole, TextWeight,
};

use crate::app::style::palette::{self, pango_weight, resolve_weight, rgba_of};
use crate::app::style::{editor_emphasis_treatment, link_underline_style};

/// Name of the shared monospace body tag applied across the editor buffer.
pub(super) const BASE_TAG_NAME: &str = "source-base";
/// Prefix identifying all tags managed by the Edit-view adapter.
pub(super) const MANAGED_TAG_PREFIX: &str = "source-";
/// Priority for the base monospace tag.
const BASE_PRIORITY: i32 = 0;
/// Priority for syntax token tags above code block surfaces.
const SYNTAX_PRIORITY_BASE: i32 = 35;
/// Priority for subdued markers above every content role.
const MARKER_PRIORITY: i32 = 1000;

/// Complete desired `GtkTextTag` configuration for one editor role.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct TagProperties {
    /// Resolved tag priority inside the editor buffer.
    pub(super) priority: i32,
    /// Whether the tag applies the active monospace family.
    pub(super) monospace: bool,
    /// Foreground ink color.
    pub(super) foreground: Rgb,
    /// Inline background color, if any.
    pub(super) background: Option<Rgb>,
    /// Paragraph background color, if any.
    pub(super) paragraph_background: Option<Rgb>,
    /// Whether inline backgrounds span the full line height.
    pub(super) background_full_height: bool,
    /// Resolved font weight, or `None` to leave inherited weight untouched.
    pub(super) weight: Option<TextWeight>,
    /// Font slant, or `None` to leave inherited slant untouched.
    pub(super) style: Option<gtk::pango::Style>,
    /// Text underline cue, or `None` to leave inherited underline untouched.
    pub(super) underline: Option<gtk::pango::Underline>,
    /// Underline color, if any.
    pub(super) underline_color: Option<Rgb>,
    /// Relative font scale, if explicitly normalized.
    pub(super) scale: Option<f64>,
    /// Extra pixels above lines, if controlled by the tag.
    pub(super) pixels_above_lines: Option<i32>,
    /// Extra pixels below lines, if controlled by the tag.
    pub(super) pixels_below_lines: Option<i32>,
}

impl TagProperties {
    /// Builds baseline tag properties with inherited inheritance-neutral defaults.
    const fn plain(priority: i32, foreground: Rgb) -> Self {
        Self {
            priority,
            monospace: false,
            foreground,
            background: None,
            paragraph_background: None,
            background_full_height: false,
            weight: None,
            style: None,
            underline: None,
            underline_color: None,
            scale: Some(1.0),
            pixels_above_lines: Some(0),
            pixels_below_lines: Some(0),
        }
    }

    /// Sets a resolved font weight.
    const fn with_weight(mut self, weight: TextWeight) -> Self {
        self.weight = Some(weight);
        self
    }

    /// Sets a font slant.
    const fn with_style(mut self, style: gtk::pango::Style) -> Self {
        self.style = Some(style);
        self
    }

    /// Sets an underline cue and its color.
    const fn with_underline(mut self, underline: gtk::pango::Underline, color: Rgb) -> Self {
        self.underline = Some(underline);
        self.underline_color = Some(color);
        self
    }
}

/// Resolved Edit-view styling inputs derived from the shared GTK style.
#[derive(Debug, Clone)]
pub(in crate::app) struct EditorStyle {
    /// Resolved semantic color palette, including high-contrast state.
    pub(super) palette: ReadPalette,
    /// Active system monospace family.
    pub(super) monospace_family: String,
    /// Whether the active monospace family exposes a semibold face.
    pub(super) semibold_available: bool,
    /// Whether the active monospace family exposes a designed italic/oblique face.
    pub(super) italic_available: bool,
    /// Device scale factor reported by the editor view.
    pub(super) scale: f64,
}

impl EditorStyle {
    /// Resolves editor styling from the shared GTK palette and font resolver.
    pub(in crate::app) fn resolve(view: &gtk::TextView, theme: ColorTheme) -> Self {
        let resolved = palette::resolve(view, theme);
        Self::new(
            resolved.palette,
            resolved.monospace_family,
            resolved.scale,
            resolved.semibold_available,
            resolved.monospace_italic_available,
        )
    }

    /// Builds an editor style from explicit resolved inputs.
    pub(super) fn new(
        palette: ReadPalette,
        monospace_family: impl Into<String>,
        scale: f64,
        semibold_available: bool,
        italic_available: bool,
    ) -> Self {
        Self {
            palette,
            monospace_family: monospace_family.into(),
            semibold_available,
            italic_available,
            scale,
        }
    }

    /// Returns whether high-contrast flattening is active.
    pub(super) const fn high_contrast(&self) -> bool {
        self.palette.high_contrast
    }

    /// Returns the resolved device scale factor.
    pub(super) const fn scale_factor(&self) -> f64 {
        self.scale
    }

    /// Computes pure tag properties for the base monospace tag.
    pub(super) const fn base_properties(&self) -> TagProperties {
        let mut properties = TagProperties::plain(BASE_PRIORITY, self.palette.ink)
            .with_weight(TextWeight::Normal)
            .with_style(gtk::pango::Style::Normal)
            .with_underline(gtk::pango::Underline::None, self.palette.ink);
        properties.monospace = true;
        properties
    }

    /// Computes pure tag properties for one source presentation role.
    pub(super) fn tag_properties(&self, source_tag: SourceTag) -> TagProperties {
        match source_tag {
            SourceTag::Heading(level) => self.heading_properties(level),
            SourceTag::Marker => self.marker_properties(),
            SourceTag::Strong => self.strong_properties(),
            SourceTag::Emphasis => self.emphasis_properties(),
            SourceTag::Image => self.image_properties(),
            SourceTag::CodeSpan => self.code_span_properties(),
            SourceTag::CodeBlock => self.code_block_properties(),
            SourceTag::Syntax(role) => self.syntax_properties(role),
            SourceTag::LinkLabel => self.link_label_properties(),
            SourceTag::LinkDestination => self.link_destination_properties(),
            SourceTag::BrokenLink => self.broken_link_properties(),
            SourceTag::BlockQuote => self.block_quote_properties(),
            SourceTag::ListMarker => self.list_marker_properties(),
            SourceTag::TaskMarker(checked) => self.task_marker_properties(checked),
            SourceTag::ThematicBreak => self.thematic_break_properties(),
        }
    }

    /// Configures the base monospace tag applied across the whole editor buffer.
    pub(super) fn configure_base_tag(&self, tag: &gtk::TextTag) {
        self.apply_properties(tag, &self.base_properties());
    }

    /// Configures one managed semantic tag's visual properties.
    ///
    /// Effective tag priorities are assigned compactly by the buffer adapter
    /// from [`priority_for`] so they stay within the tag table's bounded range.
    pub(super) fn configure_tag(&self, tag: &gtk::TextTag, source_tag: SourceTag) {
        self.apply_properties(tag, &self.tag_properties(source_tag));
    }

    /// Applies computed properties to a GTK text tag.
    fn apply_properties(&self, tag: &gtk::TextTag, properties: &TagProperties) {
        if properties.monospace {
            tag.set_family(Some(&self.monospace_family));
        } else {
            tag.set_family(None);
        }
        let foreground = rgba_of(properties.foreground);
        let background = properties.background.map(rgba_of);
        let paragraph_background = properties.paragraph_background.map(rgba_of);
        let underline_color = properties.underline_color.map(rgba_of);
        tag.set_foreground_rgba(Some(&foreground));
        tag.set_background_rgba(background.as_ref());
        tag.set_paragraph_background_rgba(paragraph_background.as_ref());
        tag.set_background_full_height(properties.background_full_height);
        if let Some(weight) = properties.weight {
            let weight = resolve_weight(weight, self.semibold_available);
            tag.set_weight(pango_weight(weight).into_glib());
        }
        if let Some(style) = properties.style {
            tag.set_style(style);
        }
        if let Some(underline) = properties.underline {
            tag.set_underline(underline);
        }
        tag.set_underline_rgba(underline_color.as_ref());
        if let Some(scale) = properties.scale {
            tag.set_scale(scale);
        }
        if let Some(pixels) = properties.pixels_above_lines {
            tag.set_pixels_above_lines(pixels);
        }
        if let Some(pixels) = properties.pixels_below_lines {
            tag.set_pixels_below_lines(pixels);
        }
    }

    /// Computes heading weight and ink without changing the monospace size.
    #[allow(clippy::missing_const_for_fn)]
    fn heading_properties(&self, level: u8) -> TagProperties {
        let heading = ReadTypography::new(DEFAULT_BODY_FONT_SIZE).heading_style(level);
        TagProperties::plain(
            priority_for(SourceTag::Heading(level)),
            self.palette.ink(heading.ink),
        )
        .with_weight(heading.weight)
        .with_style(gtk::pango::Style::Normal)
        .with_underline(gtk::pango::Underline::None, self.palette.ink(heading.ink))
    }

    /// Computes subdued marker properties.
    const fn marker_properties(&self) -> TagProperties {
        TagProperties::plain(MARKER_PRIORITY, self.palette.secondary_ink)
            .with_weight(TextWeight::Normal)
            .with_style(gtk::pango::Style::Normal)
            .with_underline(gtk::pango::Underline::None, self.palette.secondary_ink)
    }

    /// Computes strong emphasis properties.
    const fn strong_properties(&self) -> TagProperties {
        TagProperties::plain(priority_for(SourceTag::Strong), self.palette.ink)
            .with_weight(TextWeight::Bold)
            .with_style(gtk::pango::Style::Normal)
    }

    /// Computes emphasis properties with true italic or medium secondary fallback.
    const fn emphasis_properties(&self) -> TagProperties {
        let treatment = editor_emphasis_treatment(self.italic_available);
        let ink = self.palette.ink(treatment.ink);
        TagProperties::plain(priority_for(SourceTag::Emphasis), ink)
            .with_weight(treatment.weight)
            .with_style(if treatment.italic {
                gtk::pango::Style::Italic
            } else {
                gtk::pango::Style::Normal
            })
    }

    /// Computes image alt text properties.
    const fn image_properties(&self) -> TagProperties {
        TagProperties::plain(priority_for(SourceTag::Image), self.palette.link)
            .with_weight(TextWeight::Medium)
            .with_style(gtk::pango::Style::Normal)
    }

    /// Computes inline code surface properties.
    const fn code_span_properties(&self) -> TagProperties {
        let mut properties =
            TagProperties::plain(priority_for(SourceTag::CodeSpan), self.palette.ink)
                .with_weight(TextWeight::Normal)
                .with_style(gtk::pango::Style::Normal);
        properties.monospace = true;
        properties.background = Some(self.palette.code_surface);
        properties.background_full_height = true;
        let underline = if self.high_contrast() {
            gtk::pango::Underline::Single
        } else {
            gtk::pango::Underline::None
        };
        properties.underline = Some(underline);
        properties.underline_color = Some(self.palette.ink);
        properties
    }

    /// Computes block code surface properties.
    const fn code_block_properties(&self) -> TagProperties {
        let mut properties = TagProperties::plain(
            priority_for(SourceTag::CodeBlock),
            self.palette.code_block_ink,
        )
        .with_weight(TextWeight::Normal)
        .with_style(gtk::pango::Style::Normal);
        properties.monospace = true;
        let underline = if self.high_contrast() {
            gtk::pango::Underline::Single
        } else {
            gtk::pango::Underline::None
        };
        properties.underline = Some(underline);
        properties.underline_color = Some(self.palette.code_block_ink);
        properties
    }

    /// Computes syntax token colors and high-contrast non-color cues.
    fn syntax_properties(&self, role: SyntaxRole) -> TagProperties {
        let color = self.palette.syntax.color(role);
        let mut properties = TagProperties::plain(priority_for(SourceTag::Syntax(role)), color)
            .with_style(gtk::pango::Style::Normal);
        let (weight, underline) = if self.high_contrast() {
            match role {
                SyntaxRole::Keyword => (TextWeight::Bold, gtk::pango::Underline::None),
                SyntaxRole::Type => (TextWeight::Semibold, gtk::pango::Underline::None),
                SyntaxRole::Function => (TextWeight::Medium, gtk::pango::Underline::None),
                SyntaxRole::String => (TextWeight::Normal, gtk::pango::Underline::Single),
                SyntaxRole::Number => (TextWeight::Normal, gtk::pango::Underline::Double),
                SyntaxRole::Comment => (TextWeight::Normal, gtk::pango::Underline::Low),
            }
        } else {
            let weight = if role == SyntaxRole::Keyword {
                TextWeight::Semibold
            } else {
                TextWeight::Normal
            };
            (weight, gtk::pango::Underline::None)
        };
        properties.weight = Some(weight);
        properties.underline = Some(underline);
        properties.underline_color = Some(color);
        properties
    }

    /// Computes available link label properties.
    const fn link_label_properties(&self) -> TagProperties {
        let color = self.palette.link;
        TagProperties::plain(priority_for(SourceTag::LinkLabel), color)
            .with_underline(link_underline_style(false), color)
    }

    /// Computes subdued link destination properties.
    const fn link_destination_properties(&self) -> TagProperties {
        TagProperties::plain(
            priority_for(SourceTag::LinkDestination),
            self.palette.secondary_ink,
        )
        .with_underline(gtk::pango::Underline::None, self.palette.secondary_ink)
    }

    /// Computes broken-link properties with a distinct error underline cue.
    const fn broken_link_properties(&self) -> TagProperties {
        let color = self.palette.broken_link;
        TagProperties::plain(priority_for(SourceTag::BrokenLink), color)
            .with_underline(link_underline_style(true), color)
    }

    /// Computes block quote content properties.
    const fn block_quote_properties(&self) -> TagProperties {
        TagProperties::plain(
            priority_for(SourceTag::BlockQuote),
            self.palette.secondary_ink,
        )
    }

    /// Computes list marker properties.
    const fn list_marker_properties(&self) -> TagProperties {
        TagProperties::plain(
            priority_for(SourceTag::ListMarker),
            self.palette.secondary_ink,
        )
        .with_weight(TextWeight::Normal)
        .with_style(gtk::pango::Style::Normal)
        .with_underline(gtk::pango::Underline::None, self.palette.secondary_ink)
    }

    /// Computes task marker properties with a high-contrast checked cue.
    const fn task_marker_properties(&self, checked: bool) -> TagProperties {
        let color = if checked {
            self.palette.task_checked
        } else {
            self.palette.task_unchecked
        };
        let weight = if self.high_contrast() && checked {
            TextWeight::Bold
        } else {
            TextWeight::Normal
        };
        TagProperties::plain(priority_for(SourceTag::TaskMarker(checked)), color)
            .with_weight(weight)
            .with_style(gtk::pango::Style::Normal)
    }

    /// Computes thematic break properties.
    const fn thematic_break_properties(&self) -> TagProperties {
        TagProperties::plain(priority_for(SourceTag::ThematicBreak), self.palette.rule)
            .with_style(gtk::pango::Style::Normal)
            .with_underline(gtk::pango::Underline::None, self.palette.rule)
    }
}

/// Returns the fixed GTK tag name for a source presentation role.
pub(super) fn tag_name(tag: SourceTag) -> String {
    let suffix = match tag {
        SourceTag::Heading(level) => format!("heading-{level}"),
        SourceTag::Marker => "marker".to_owned(),
        SourceTag::Strong => "strong".to_owned(),
        SourceTag::Emphasis => "emphasis".to_owned(),
        SourceTag::Image => "image".to_owned(),
        SourceTag::CodeSpan => "code-span".to_owned(),
        SourceTag::CodeBlock => "code-block".to_owned(),
        SourceTag::Syntax(role) => format!("syntax-{}", role.name()),
        SourceTag::LinkLabel => "link-label".to_owned(),
        SourceTag::LinkDestination => "link-destination".to_owned(),
        SourceTag::BrokenLink => "broken-link".to_owned(),
        SourceTag::BlockQuote => "blockquote".to_owned(),
        SourceTag::ListMarker => "list-marker".to_owned(),
        SourceTag::TaskMarker(true) => "task-checked".to_owned(),
        SourceTag::TaskMarker(false) => "task-unchecked".to_owned(),
        SourceTag::ThematicBreak => "thematic-break".to_owned(),
    };
    format!("{MANAGED_TAG_PREFIX}{suffix}")
}

/// Returns the fixed priority for a source presentation role.
pub(super) const fn priority_for(tag: SourceTag) -> i32 {
    match tag {
        SourceTag::Heading(_) => 40,
        SourceTag::Marker => MARKER_PRIORITY,
        SourceTag::Strong => 50,
        SourceTag::Emphasis => 55,
        SourceTag::Image => 45,
        SourceTag::CodeSpan => 60,
        SourceTag::CodeBlock => 30,
        SourceTag::Syntax(role) => SYNTAX_PRIORITY_BASE + syntax_role_priority(role),
        SourceTag::LinkLabel => 70,
        SourceTag::BrokenLink => 80,
        SourceTag::LinkDestination => 75,
        SourceTag::BlockQuote => 20,
        SourceTag::ListMarker => 990,
        SourceTag::TaskMarker(_) => 85,
        SourceTag::ThematicBreak => 25,
    }
}

/// Returns a stable priority offset for syntax roles.
const fn syntax_role_priority(role: SyntaxRole) -> i32 {
    match role {
        SyntaxRole::Keyword => 5,
        SyntaxRole::Type => 4,
        SyntaxRole::Function => 3,
        SyntaxRole::String => 2,
        SyntaxRole::Number => 1,
        SyntaxRole::Comment => 0,
    }
}

/// Returns one representative role for every managed fixed tag name.
pub(super) fn managed_roles() -> Vec<SourceTag> {
    let mut roles = Vec::new();
    for level in 1..=6 {
        roles.push(SourceTag::Heading(level));
    }
    roles.extend([
        SourceTag::Marker,
        SourceTag::Strong,
        SourceTag::Emphasis,
        SourceTag::Image,
        SourceTag::CodeSpan,
        SourceTag::CodeBlock,
        SourceTag::LinkLabel,
        SourceTag::LinkDestination,
        SourceTag::BrokenLink,
        SourceTag::BlockQuote,
        SourceTag::ListMarker,
        SourceTag::TaskMarker(true),
        SourceTag::TaskMarker(false),
        SourceTag::ThematicBreak,
    ]);
    for role in [
        SyntaxRole::Keyword,
        SyntaxRole::Type,
        SyntaxRole::Function,
        SyntaxRole::String,
        SyntaxRole::Number,
        SyntaxRole::Comment,
    ] {
        roles.push(SourceTag::Syntax(role));
    }
    roles
}

#[cfg(test)]
mod tests {
    use gtk4 as gtk;

    use cartapacio::document::source::SourceTag;
    use cartapacio::theme::{ColorTheme, InkRole, ReadPalette, Rgb, SyntaxRole, TextWeight};

    use super::{
        BASE_TAG_NAME, EditorStyle, MANAGED_TAG_PREFIX, managed_roles, priority_for, tag_name,
    };

    fn style(high_contrast: bool, italic_available: bool) -> EditorStyle {
        let palette = ReadPalette::derive_with_theme(
            Rgb::new(0x20, 0x20, 0x20),
            Rgb::new(0xff, 0xff, 0xff),
            Rgb::new(0x1c, 0x71, 0xd8),
            high_contrast,
            ColorTheme::Automatic,
        );
        EditorStyle::new(palette, "DejaVu Sans Mono", 1.0, false, italic_available)
    }

    #[test]
    fn tag_names_use_the_managed_prefix_and_fixed_suffixes() {
        assert_eq!(BASE_TAG_NAME, "source-base");
        assert_eq!(tag_name(SourceTag::Heading(1)), "source-heading-1");
        assert_eq!(tag_name(SourceTag::CodeBlock), "source-code-block");
        assert_eq!(
            tag_name(SourceTag::Syntax(SyntaxRole::Keyword)),
            "source-syntax-keyword"
        );
        assert_eq!(tag_name(SourceTag::TaskMarker(true)), "source-task-checked");
        assert!(
            managed_roles()
                .into_iter()
                .all(|role| tag_name(role).starts_with(MANAGED_TAG_PREFIX))
        );
    }

    #[test]
    fn base_and_all_roles_keep_one_monospace_size_and_line_height() {
        let style = style(false, false);
        let base = style.base_properties();
        assert_eq!(base.priority, 0);
        assert!(base.monospace);
        assert_eq!(base.foreground, style.palette.ink);
        assert_eq!(base.scale, Some(1.0));
        assert_eq!(base.pixels_above_lines, Some(0));
        assert_eq!(base.pixels_below_lines, Some(0));
        for role in managed_roles() {
            let properties = style.tag_properties(role);
            assert_eq!(properties.scale, Some(1.0), "{role:?}");
            assert_eq!(properties.pixels_above_lines, Some(0), "{role:?}");
            assert_eq!(properties.pixels_below_lines, Some(0), "{role:?}");
            assert_eq!(properties.priority, priority_for(role), "{role:?}");
        }
    }

    #[test]
    fn markers_outrank_content_roles_and_use_subdued_secondary_ink() {
        let style = style(false, false);
        let marker_priority = priority_for(SourceTag::Marker);
        for role in [
            SourceTag::Heading(1),
            SourceTag::Strong,
            SourceTag::Emphasis,
            SourceTag::CodeSpan,
            SourceTag::CodeBlock,
            SourceTag::LinkLabel,
            SourceTag::LinkDestination,
            SourceTag::Syntax(SyntaxRole::Keyword),
        ] {
            assert!(
                marker_priority > priority_for(role),
                "marker must outrank {role:?}"
            );
        }
        let marker = style.tag_properties(SourceTag::Marker);
        assert_eq!(marker.priority, marker_priority);
        assert_eq!(marker.foreground, style.palette.secondary_ink);
        assert_eq!(marker.weight, Some(TextWeight::Normal));
        assert_eq!(marker.style, Some(gtk::pango::Style::Normal));
        assert_eq!(marker.underline, Some(gtk::pango::Underline::None));
    }

    #[test]
    fn headings_use_weight_and_color_without_scale_changes() {
        let style = style(false, false);
        let h1 = style.tag_properties(SourceTag::Heading(1));
        assert_eq!(h1.weight, Some(TextWeight::Bold));
        assert_eq!(h1.foreground, style.palette.heading);
        assert_eq!(h1.scale, Some(1.0));
        let h4 = style.tag_properties(SourceTag::Heading(4));
        assert_eq!(h4.weight, Some(TextWeight::Semibold));
        let h5 = style.tag_properties(SourceTag::Heading(5));
        assert_eq!(h5.foreground, style.palette.secondary_heading);
        let h6 = style.tag_properties(SourceTag::Heading(6));
        assert_eq!(h6.weight, Some(TextWeight::Medium));
        assert_eq!(h6.foreground, style.palette.secondary_heading);
    }

    #[test]
    fn emphasis_uses_true_italic_or_medium_secondary_fallback() {
        let true_italic = style(false, true).tag_properties(SourceTag::Emphasis);
        assert_eq!(true_italic.style, Some(gtk::pango::Style::Italic));
        assert_eq!(true_italic.weight, Some(TextWeight::Normal));
        assert_eq!(
            true_italic.foreground,
            style(false, true).palette.ink(InkRole::Primary)
        );

        let fallback = style(false, false).tag_properties(SourceTag::Emphasis);
        assert_eq!(fallback.style, Some(gtk::pango::Style::Normal));
        assert_eq!(fallback.weight, Some(TextWeight::Medium));
        assert_eq!(
            fallback.foreground,
            style(false, false).palette.ink(InkRole::Secondary)
        );
        assert_ne!(fallback.style, Some(gtk::pango::Style::Oblique));
    }

    #[test]
    fn code_surfaces_syntax_colors_and_link_cues_are_configured() {
        let style = style(false, true);
        let code_span = style.tag_properties(SourceTag::CodeSpan);
        assert!(code_span.monospace);
        assert!(code_span.background_full_height);
        assert_eq!(code_span.background, Some(style.palette.code_surface));
        assert_eq!(code_span.underline, Some(gtk::pango::Underline::None));
        let code_block = style.tag_properties(SourceTag::CodeBlock);
        assert!(code_block.monospace);
        assert_eq!(code_block.paragraph_background, None);
        assert_eq!(code_block.underline, Some(gtk::pango::Underline::None));
        let keyword = style.tag_properties(SourceTag::Syntax(SyntaxRole::Keyword));
        assert_eq!(
            keyword.foreground,
            style.palette.syntax.color(SyntaxRole::Keyword)
        );
        assert_eq!(keyword.weight, Some(TextWeight::Semibold));
        let link = style.tag_properties(SourceTag::LinkLabel);
        assert_eq!(link.underline, Some(gtk::pango::Underline::Single));
        assert_eq!(link.foreground, style.palette.link);
        let broken = style.tag_properties(SourceTag::BrokenLink);
        assert_eq!(broken.underline, Some(gtk::pango::Underline::Error));
        assert!(priority_for(SourceTag::BrokenLink) > priority_for(SourceTag::LinkLabel));
        let destination = style.tag_properties(SourceTag::LinkDestination);
        assert_eq!(destination.underline, Some(gtk::pango::Underline::None));
        assert_eq!(destination.foreground, style.palette.secondary_ink);
    }

    #[test]
    fn semibold_is_resolved_to_bold_when_the_monospace_family_lacks_it() {
        let style = EditorStyle::new(
            ReadPalette::derive_with_theme(
                Rgb::new(0x20, 0x20, 0x20),
                Rgb::new(0xff, 0xff, 0xff),
                Rgb::new(0x1c, 0x71, 0xd8),
                false,
                ColorTheme::Automatic,
            ),
            "DejaVu Sans Mono",
            1.0,
            false,
            false,
        );
        let h4 = style.tag_properties(SourceTag::Heading(4));
        assert_eq!(h4.weight, Some(TextWeight::Semibold));
        assert_eq!(h4.priority, priority_for(SourceTag::Heading(4)));
        let keyword = style.tag_properties(SourceTag::Syntax(SyntaxRole::Keyword));
        assert_eq!(keyword.weight, Some(TextWeight::Semibold));
    }

    #[test]
    fn high_contrast_adds_non_color_cues_for_code_and_syntax() {
        let style = style(true, false);
        assert!(style.high_contrast());
        assert_eq!(style.scale_factor(), 1.0);
        let code_span = style.tag_properties(SourceTag::CodeSpan);
        assert_eq!(code_span.underline, Some(gtk::pango::Underline::Single));
        assert_eq!(code_span.background, Some(style.palette.background));
        let code_block = style.tag_properties(SourceTag::CodeBlock);
        assert_eq!(code_block.underline, Some(gtk::pango::Underline::Single));
        let keyword = style.tag_properties(SourceTag::Syntax(SyntaxRole::Keyword));
        assert_eq!(keyword.weight, Some(TextWeight::Bold));
        assert_eq!(keyword.underline, Some(gtk::pango::Underline::None));
        let type_name = style.tag_properties(SourceTag::Syntax(SyntaxRole::Type));
        assert_eq!(type_name.weight, Some(TextWeight::Semibold));
        let function = style.tag_properties(SourceTag::Syntax(SyntaxRole::Function));
        assert_eq!(function.weight, Some(TextWeight::Medium));
        let string = style.tag_properties(SourceTag::Syntax(SyntaxRole::String));
        assert_eq!(string.underline, Some(gtk::pango::Underline::Single));
        let number = style.tag_properties(SourceTag::Syntax(SyntaxRole::Number));
        assert_eq!(number.underline, Some(gtk::pango::Underline::Double));
        let comment = style.tag_properties(SourceTag::Syntax(SyntaxRole::Comment));
        assert_eq!(comment.underline, Some(gtk::pango::Underline::Low));
        let checked = style.tag_properties(SourceTag::TaskMarker(true));
        assert_eq!(checked.weight, Some(TextWeight::Bold));
        let unchecked = style.tag_properties(SourceTag::TaskMarker(false));
        assert_eq!(unchecked.weight, Some(TextWeight::Normal));
    }
}
