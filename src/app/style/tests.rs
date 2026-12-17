//! Unit tests for the shared GTK style palette and Read-view style adapter.

use cartapacio::document::preview::PreviewTag;
use cartapacio::theme::{
    COLOR_THEMES, ColorTheme, DEFAULT_BODY_FONT_SIZE, InkRole, ReadRole, Rgb, SyntaxRole,
    TextWeight, ThemePolarity,
};

use super::palette::{
    body_pixels_from_description, face_supports_designed_italic, parse_font_family,
    parse_font_family_or, resolve_weight, select_available_family,
};
use super::{
    color_scheme, editor_emphasis_treatment, link_underline_style, read_role, themed_surface_css,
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

#[test]
fn monospace_italic_probe_accepts_only_non_synthesized_italic_or_oblique_faces() {
    use gtk4::pango::Style;
    assert!(face_supports_designed_italic(false, Style::Italic));
    assert!(face_supports_designed_italic(false, Style::Oblique));
    assert!(!face_supports_designed_italic(true, Style::Italic));
    assert!(!face_supports_designed_italic(true, Style::Oblique));
    assert!(!face_supports_designed_italic(false, Style::Normal));
}

#[test]
fn emphasis_uses_true_italic_when_available_and_medium_secondary_fallback_otherwise() {
    let true_italic = editor_emphasis_treatment(true);
    assert!(true_italic.italic);
    assert_eq!(true_italic.weight, TextWeight::Normal);
    assert_eq!(true_italic.ink, InkRole::Primary);

    let fallback = editor_emphasis_treatment(false);
    assert!(!fallback.italic);
    assert_eq!(fallback.weight, TextWeight::Medium);
    assert_eq!(fallback.ink, InkRole::Secondary);
}
