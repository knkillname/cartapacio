use super::{
    BODY_TEXT_MIN_CONTRAST, COLOR_THEMES, ColorTheme, InkRole, LARGE_TEXT_MIN_CONTRAST,
    ReadPalette, ReadTypography, Rgb, SyntaxRole, TextWeight, ThemePolarity,
};

const EXPECTED_NAMED_THEMES: [(ColorTheme, &str, &str, ThemePolarity); 14] = [
    (
        ColorTheme::Monokai,
        "monokai",
        "Monokai",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::Dracula,
        "dracula",
        "Dracula",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::GitHubLight,
        "github-light",
        "GitHub Light",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::GitHubDark,
        "github-dark",
        "GitHub Dark",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::IdleNew,
        "idle-new",
        "IDLE New",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::IdleDark,
        "idle-dark",
        "IDLE Dark",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::SolarizedLight,
        "solarized-light",
        "Solarized Light",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::SolarizedDark,
        "solarized-dark",
        "Solarized Dark",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::GruvboxLight,
        "gruvbox-light",
        "Gruvbox Light",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::GruvboxDark,
        "gruvbox-dark",
        "Gruvbox Dark",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::OneLight,
        "one-light",
        "One Light",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::OneDark,
        "one-dark",
        "One Dark",
        ThemePolarity::Dark,
    ),
    (
        ColorTheme::ZimLight,
        "zim-light",
        "Zim Light",
        ThemePolarity::Light,
    ),
    (
        ColorTheme::ZimDark,
        "zim-dark",
        "Zim Dark",
        ThemePolarity::Dark,
    ),
];

#[test]
fn heading_size_steps_are_distinct_and_deep_levels_stay_at_body_scale() {
    let tokens = ReadTypography::new(16.0);
    let h1 = tokens.heading_style(1);
    let h2 = tokens.heading_style(2);
    let h3 = tokens.heading_style(3);
    let body = 1.0;
    assert!(h1.scale > h2.scale && h2.scale > h3.scale && h3.scale > body);
    assert_eq!(h1.scale, 1.75);
    assert_eq!(h2.scale, 1.4);
    assert_eq!(h3.scale, 1.2);
    for level in 4..=6 {
        let style = tokens.heading_style(level);
        assert_eq!(style.scale, 1.0);
    }
    assert_eq!(
        (h1.weight, h2.weight, h3.weight),
        (TextWeight::Bold, TextWeight::Bold, TextWeight::Bold)
    );
}

#[test]
fn deep_headings_are_pairwise_distinguishable_by_weight_or_ink() {
    let tokens = ReadTypography::new(16.0);
    let h4 = tokens.heading_style(4);
    let h5 = tokens.heading_style(5);
    let h6 = tokens.heading_style(6);
    assert_eq!(h4.scale, h5.scale);
    assert_eq!(h5.scale, h6.scale);
    assert_ne!((h4.weight, h4.ink), (h5.weight, h5.ink));
    assert_ne!((h5.weight, h5.ink), (h6.weight, h6.ink));
    assert_ne!((h4.weight, h4.ink), (h6.weight, h6.ink));
    assert_eq!(h4.ink, InkRole::Heading);
    assert_eq!(h5.ink, InkRole::HeadingSecondary);
    assert_eq!(h6.ink, InkRole::HeadingSecondary);
    assert_eq!(h6.weight, TextWeight::Medium);
}

#[test]
fn emphasis_avoids_italics_and_uses_a_non_bold_treatment_distinct_from_strong() {
    for italic_available in [true, false] {
        let emphasis = ReadTypography::emphasis_style(italic_available);
        assert!(!emphasis.italic);
        assert_eq!(emphasis.weight, TextWeight::Medium);
        assert_eq!(emphasis.ink, InkRole::Secondary);
        assert_ne!(emphasis.weight, TextWeight::Bold);
        assert_ne!(emphasis.weight, TextWeight::Normal);
    }
}

#[test]
fn heading_and_block_spacing_are_monotonic_and_heading_space_is_top_heavy() {
    let tokens = ReadTypography::new(16.0);
    for level in 1..=6 {
        assert!(tokens.heading_spacing_above(level) > tokens.heading_spacing_below(level));
    }
    for level in 1..6 {
        assert!(tokens.heading_spacing_above(level) >= tokens.heading_spacing_above(level + 1));
        assert!(tokens.heading_spacing_below(level) >= tokens.heading_spacing_below(level + 1));
    }
    assert!(tokens.paragraph_spacing() > 0);
    assert!(tokens.block_spacing() >= tokens.paragraph_spacing());
    assert!(tokens.rule_spacing() >= tokens.block_spacing());
    assert!(tokens.quote_indent(2) > tokens.quote_indent(1));
    assert!(tokens.list_left_margin(1) > tokens.list_left_margin(0));
}

#[test]
fn typography_scales_relatively_with_system_body_size() {
    let normal = ReadTypography::new(16.0);
    let large = ReadTypography::new(32.0);
    assert_eq!(
        large.heading_pixel_size(1),
        normal.heading_pixel_size(1) * 2.0
    );
    assert_eq!(large.heading_style(2).scale, normal.heading_style(2).scale);
    assert_eq!(
        large.code_span_pixel_size(),
        normal.code_span_pixel_size() * 2.0
    );
    assert_eq!(
        large.code_block_pixel_size(),
        normal.code_block_pixel_size() * 2.0
    );
    assert!(large.heading_spacing_above(1) > normal.heading_spacing_above(1) * 2 - 2);
    assert!(large.paragraph_spacing() >= normal.paragraph_spacing() * 2 - 1);
    assert_eq!(
        large.math_font_size(false),
        normal.math_font_size(false) * 2.0
    );
    assert!(large.math_font_size(true) > large.math_font_size(false));
    assert_eq!(normal.heading_pixel_size(3), 19.2);
    assert_eq!(normal.code_span_pixel_size(), 14.4);
    assert_eq!(normal.heading_style(5).weight, TextWeight::Semibold);
    assert_eq!(normal.heading_style(6).weight, TextWeight::Medium);
}

#[test]
fn invalid_body_font_size_falls_back_to_default() {
    assert_eq!(
        ReadTypography::new(f64::NAN).body_font_size(),
        super::DEFAULT_BODY_FONT_SIZE
    );
    assert_eq!(
        ReadTypography::new(0.0).body_font_size(),
        super::DEFAULT_BODY_FONT_SIZE
    );
    assert_eq!(
        ReadTypography::new(-4.0).body_font_size(),
        super::DEFAULT_BODY_FONT_SIZE
    );
}

#[test]
fn rgb_hex_roundtrip_and_contrast_math() {
    let color = Rgb::from_hex("#1C71D8").expect("valid hex");
    assert_eq!(color, Rgb::new(0x1c, 0x71, 0xd8));
    assert_eq!(color.to_hex(), "#1c71d8");
    assert!(Rgb::from_hex("1c71d8").is_some());
    assert!(Rgb::from_hex("#fff").is_none());
    assert!(Rgb::from_hex("#gggggg").is_none());
    assert!((Rgb::WHITE.contrast_ratio(Rgb::BLACK) - 21.0).abs() < 0.001);
    assert!((Rgb::new(128, 128, 128).contrast_ratio(Rgb::new(128, 128, 128)) - 1.0).abs() < 1e-9);
}

#[test]
fn color_themes_expose_stable_ids_labels_aliases_and_polarity() {
    assert_eq!(COLOR_THEMES[0], ColorTheme::Automatic);
    assert_eq!(COLOR_THEMES.len(), 15);
    assert_eq!(ColorTheme::default(), ColorTheme::Automatic);
    assert_eq!(ColorTheme::Automatic.polarity(), None);
    assert_eq!(
        ColorTheme::from_id("colorblind-safe"),
        Some(ColorTheme::Automatic)
    );
    assert_eq!(
        ColorTheme::from_id("idle-classic"),
        Some(ColorTheme::IdleNew)
    );
    assert_eq!(ColorTheme::from_id("unknown"), None);

    for (theme, id, label, polarity) in EXPECTED_NAMED_THEMES {
        assert_eq!(theme.id(), id);
        assert_eq!(theme.label(), label);
        assert_eq!(theme.polarity(), Some(polarity));
        assert_eq!(ColorTheme::from_id(id), Some(theme));
    }
    for theme in COLOR_THEMES {
        assert_eq!(ColorTheme::from_id(theme.id()), Some(theme));
        assert_ne!(theme.label(), "");
    }
    assert_eq!(
        COLOR_THEMES
            .iter()
            .filter(|theme| theme.polarity() == Some(ThemePolarity::Light))
            .count(),
        6
    );
    assert_eq!(
        COLOR_THEMES
            .iter()
            .filter(|theme| theme.polarity() == Some(ThemePolarity::Dark))
            .count(),
        8
    );
}

#[test]
fn light_and_dark_palette_derivations_meet_contrast_targets() {
    let light = ReadPalette::derive(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::WHITE,
        Rgb::new(0x1c, 0x71, 0xd8),
        false,
    );
    let dark = ReadPalette::derive(
        Rgb::new(0xf6, 0xf6, 0xf6),
        Rgb::new(0x1d, 0x1d, 0x1d),
        Rgb::new(0x78, 0xae, 0xff),
        false,
    );
    for palette in [light, dark] {
        assert!(palette.ink.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.secondary_ink.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.heading.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(
            palette.secondary_heading.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
        );
        assert!(palette.link.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(palette.broken_link.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert_ne!(palette.broken_link, palette.link);
        assert!(palette.broken_link_uses_distinct_underline());
        assert!(palette.rule.contrast_ratio(palette.background) >= LARGE_TEXT_MIN_CONTRAST);
        assert!(palette.task_checked.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
        assert!(
            palette.task_unchecked.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
        );
        assert!(palette.task_checked.contrast_ratio(palette.background) > 1.0);
        assert_ne!(palette.task_checked, palette.task_unchecked);
        assert_ne!(palette.secondary_ink, palette.ink);
        assert_ne!(palette.secondary_heading, palette.heading);
        assert_ne!(palette.code_surface, palette.background);
        assert_ne!(palette.code_block_surface, palette.background);
        assert_eq!(palette.code_block_surface, palette.code_surface);
        assert_eq!(palette.code_block_ink, palette.ink);
        assert_ne!(palette.heading, palette.ink);
        let roles = [
            SyntaxRole::Keyword,
            SyntaxRole::Type,
            SyntaxRole::Function,
            SyntaxRole::String,
            SyntaxRole::Number,
            SyntaxRole::Comment,
        ];
        for role in roles {
            let color = palette.syntax.color(role);
            assert!(
                color.contrast_ratio(palette.code_surface) >= BODY_TEXT_MIN_CONTRAST,
                "{role:?} must meet body contrast on the code surface"
            );
        }
        for (index, first) in roles.iter().enumerate() {
            for second in &roles[index + 1..] {
                assert_ne!(
                    palette.syntax.color(*first),
                    palette.syntax.color(*second),
                    "{first:?} and {second:?} must remain distinct"
                );
            }
        }
    }
    assert!(light.heading.blue > light.heading.red);
    assert!(dark.heading.blue > dark.heading.red);
    for palette in [light, dark] {
        assert!(palette.task_unchecked.red > palette.task_unchecked.green);
        assert!(palette.task_checked.green > palette.task_checked.red);
    }
    assert_eq!(light.ink(InkRole::Heading), light.heading);
    assert_eq!(
        light.ink(InkRole::HeadingSecondary),
        light.secondary_heading
    );
}

#[test]
fn contrast_fallback_fixes_low_contrast_foreground_and_deepens_roles() {
    let washed_out = Rgb::new(0xf0, 0xf0, 0xf0);
    let background = Rgb::WHITE;
    assert!(washed_out.contrast_ratio(background) < BODY_TEXT_MIN_CONTRAST);
    let fixed = washed_out.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
    assert!(fixed.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);

    let palette = ReadPalette::derive(washed_out, background, washed_out, false);
    assert!(palette.ink.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.secondary_ink.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.heading.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.link.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.rule.contrast_ratio(background) >= LARGE_TEXT_MIN_CONTRAST);
}

#[test]
fn named_color_themes_meet_contrast_targets_with_distinct_surfaces() {
    let light_background = Rgb::WHITE;
    let dark_background = Rgb::new(0x1d, 0x1d, 0x1d);
    let light_fg = Rgb::new(0x20, 0x20, 0x20);
    let dark_fg = Rgb::new(0xf6, 0xf6, 0xf6);
    let accent = Rgb::new(0x1c, 0x71, 0xd8);
    let default = ReadPalette::derive(light_fg, light_background, accent, false);
    assert_eq!(
        ReadPalette::derive_with_theme(
            light_fg,
            light_background,
            accent,
            false,
            ColorTheme::Automatic
        ),
        default
    );
    for theme in COLOR_THEMES {
        if theme == ColorTheme::Automatic {
            continue;
        }
        let spec = super::themes::named_spec(theme).expect("named theme spec");
        for (foreground, background) in [(light_fg, light_background), (dark_fg, dark_background)] {
            let palette =
                ReadPalette::derive_with_theme(foreground, background, accent, false, theme);
            assert_eq!(palette.background, spec.page_background);
            assert!(palette.ink.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
            assert!(
                palette.secondary_ink.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
            );
            assert!(palette.heading.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
            assert!(
                palette.secondary_heading.contrast_ratio(palette.background)
                    >= BODY_TEXT_MIN_CONTRAST
            );
            assert!(palette.link.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST);
            assert!(
                palette.broken_link.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
            );
            assert_ne!(palette.broken_link, palette.link);
            assert!(palette.broken_link_uses_distinct_underline());
            assert!(palette.rule.contrast_ratio(palette.background) >= LARGE_TEXT_MIN_CONTRAST);
            assert!(
                palette.task_checked.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
            );
            assert!(
                palette.task_unchecked.contrast_ratio(palette.background) >= BODY_TEXT_MIN_CONTRAST
            );
            assert_ne!(palette.task_checked, palette.task_unchecked);
            assert!(palette.ink.contrast_ratio(palette.code_surface) >= BODY_TEXT_MIN_CONTRAST);
            assert!(
                palette
                    .code_block_ink
                    .contrast_ratio(palette.code_block_surface)
                    >= BODY_TEXT_MIN_CONTRAST
            );
            assert_ne!(palette.code_surface, palette.background);
            assert_ne!(palette.code_block_surface, palette.background);
            assert_ne!(palette.code_block_surface, palette.code_surface);
            let roles = [
                SyntaxRole::Keyword,
                SyntaxRole::Type,
                SyntaxRole::Function,
                SyntaxRole::String,
                SyntaxRole::Number,
                SyntaxRole::Comment,
            ];
            for role in roles {
                assert!(
                    palette
                        .syntax
                        .color(role)
                        .contrast_ratio(palette.code_block_surface)
                        >= BODY_TEXT_MIN_CONTRAST,
                    "{theme:?} {role:?} needs body contrast on its code surface"
                );
            }
            for (index, first) in roles.iter().enumerate() {
                for second in &roles[index + 1..] {
                    assert_ne!(
                        palette.syntax.color(*first),
                        palette.syntax.color(*second),
                        "{theme:?} syntax tokens must remain distinct"
                    );
                }
            }
        }
    }
}

#[test]
fn named_color_themes_are_distinct_and_high_contrast_flattens_each_theme() {
    let light_background = Rgb::WHITE;
    let light_fg = Rgb::new(0x20, 0x20, 0x20);
    let accent = Rgb::new(0x1c, 0x71, 0xd8);
    let mut named_page_surfaces = Vec::new();
    let mut named_inline_surfaces = Vec::new();
    let mut named_code_surfaces = Vec::new();
    assert_eq!(COLOR_THEMES[0], ColorTheme::Automatic);
    for theme in COLOR_THEMES {
        if theme != ColorTheme::Automatic {
            let light =
                ReadPalette::derive_with_theme(light_fg, light_background, accent, false, theme);
            named_page_surfaces.push(light.background);
            named_inline_surfaces.push(light.code_surface);
            named_code_surfaces.push(light.code_block_surface);
        }
        let high_contrast =
            ReadPalette::derive_with_theme(Rgb::WHITE, Rgb::BLACK, accent, true, theme);
        assert_eq!(high_contrast.background, Rgb::BLACK);
        assert_eq!(high_contrast.heading, Rgb::WHITE);
        assert_eq!(high_contrast.code_surface, Rgb::BLACK);
        assert_eq!(high_contrast.code_block_surface, Rgb::BLACK);
        assert_eq!(high_contrast.code_block_ink, Rgb::WHITE);
        assert_eq!(high_contrast.task_checked, Rgb::WHITE);
        assert_eq!(high_contrast.task_unchecked, Rgb::WHITE);
        assert_eq!(
            high_contrast.syntax,
            ReadPalette::derive_with_theme(
                Rgb::WHITE,
                Rgb::BLACK,
                accent,
                true,
                ColorTheme::Automatic
            )
            .syntax
        );
    }
    assert_eq!(named_code_surfaces.len(), COLOR_THEMES.len() - 1);
    let unique_inline: std::collections::HashSet<_> =
        named_inline_surfaces.iter().copied().collect();
    assert_eq!(unique_inline.len(), named_inline_surfaces.len());
    let unique_code: std::collections::HashSet<_> = named_code_surfaces.iter().copied().collect();
    assert_eq!(unique_code.len(), named_code_surfaces.len());
    assert!(named_page_surfaces.len() >= COLOR_THEMES.len() - 1);
}

#[test]
fn idle_new_and_dark_themes_keep_idle_anchors_and_polarity() {
    let light = super::themes::named_spec(ColorTheme::IdleNew).expect("named IDLE New theme");
    assert_eq!(light.polarity, ThemePolarity::Light);
    assert_eq!(light.page_background, Rgb::WHITE);
    assert_eq!(light.page_ink, Rgb::BLACK);
    assert_eq!(light.code_surface, Rgb::new(0xec, 0xec, 0xec));
    assert_eq!(light.code_block_surface, Rgb::new(0xf7, 0xf7, 0xf7));
    assert_eq!(light.code_block_ink, Rgb::new(0x00, 0x00, 0x00));
    assert_eq!(light.heading, Rgb::new(0x00, 0x00, 0xff));
    assert_eq!(light.task_checked, Rgb::new(0x00, 0xaa, 0x00));
    assert_eq!(light.task_unchecked, Rgb::new(0xdd, 0x00, 0x00));
    assert_eq!(light.syntax.keyword, Rgb::new(0xff, 0x77, 0x00));
    assert_eq!(light.syntax.type_name, Rgb::new(0x90, 0x00, 0x90));
    assert_eq!(light.syntax.function, Rgb::new(0x00, 0x00, 0xff));
    assert_eq!(light.syntax.string, Rgb::new(0x00, 0xaa, 0x00));
    assert_eq!(light.syntax.number, Rgb::new(0x77, 0x00, 0x00));
    assert_eq!(light.syntax.comment, Rgb::new(0xdd, 0x00, 0x00));
    assert_eq!(ColorTheme::IdleNew.id(), "idle-new");
    assert_eq!(ColorTheme::IdleNew.label(), "IDLE New");
    assert_eq!(
        ColorTheme::from_id("idle-classic"),
        Some(ColorTheme::IdleNew)
    );

    let dark = super::themes::named_spec(ColorTheme::IdleDark).expect("named IDLE Dark theme");
    assert_eq!(dark.polarity, ThemePolarity::Dark);
    assert_eq!(dark.page_background, Rgb::new(0x00, 0x22, 0x40));
    assert_eq!(dark.page_ink, Rgb::WHITE);
    assert_eq!(dark.code_block_surface, Rgb::new(0x00, 0x1a, 0x33));
    assert_eq!(dark.syntax.keyword, Rgb::new(0xff, 0x80, 0x00));
    assert_eq!(dark.syntax.type_name, Rgb::new(0xff, 0x00, 0xff));
    assert_eq!(dark.syntax.function, Rgb::new(0x5e, 0x5e, 0xff));
    assert_eq!(dark.syntax.string, Rgb::new(0x02, 0xff, 0x02));
    assert_eq!(dark.syntax.comment, Rgb::new(0xdd, 0x00, 0x00));
    assert_eq!(ColorTheme::IdleDark.id(), "idle-dark");
    assert_eq!(ColorTheme::IdleDark.label(), "IDLE Dark");

    let palette = ReadPalette::derive_with_theme(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::WHITE,
        Rgb::new(0x1c, 0x71, 0xd8),
        false,
        ColorTheme::IdleNew,
    );
    let roles = [
        SyntaxRole::Keyword,
        SyntaxRole::Type,
        SyntaxRole::Function,
        SyntaxRole::String,
        SyntaxRole::Number,
        SyntaxRole::Comment,
    ];
    for (index, first) in roles.iter().enumerate() {
        for second in &roles[index + 1..] {
            assert_ne!(
                palette.syntax.color(*first),
                palette.syntax.color(*second),
                "IDLE New tokens must remain distinct after contrast enforcement"
            );
        }
    }
}

#[test]
fn zim_themes_keep_tango_anchors_and_distinct_heading_and_link_colors() {
    let light = super::themes::named_spec(ColorTheme::ZimLight).expect("named Zim Light theme");
    assert_eq!(light.polarity, ThemePolarity::Light);
    assert_eq!(light.page_background, Rgb::WHITE);
    assert_eq!(light.page_ink, Rgb::new(0x2e, 0x34, 0x36));
    assert_eq!(light.code_surface, Rgb::new(0xf1, 0xf1, 0xef));
    assert_eq!(light.code_block_surface, Rgb::new(0xe5, 0xe5, 0xe2));
    assert_eq!(light.code_block_ink, Rgb::new(0x2e, 0x34, 0x36));
    assert_eq!(light.heading, Rgb::new(0x4e, 0x9a, 0x06));
    assert_eq!(light.link, Rgb::new(0x34, 0x65, 0xa4));
    assert_eq!(light.task_checked, Rgb::new(0x4e, 0x9a, 0x06));
    assert_eq!(light.task_unchecked, Rgb::new(0xcc, 0x00, 0x00));
    assert_eq!(light.syntax.keyword, Rgb::new(0xa4, 0x00, 0x00));
    assert_eq!(light.syntax.type_name, Rgb::new(0x75, 0x50, 0x7b));
    assert_eq!(light.syntax.function, Rgb::new(0xce, 0x5c, 0x00));
    assert_eq!(light.syntax.string, Rgb::new(0x4e, 0x9a, 0x06));
    assert_eq!(light.syntax.number, Rgb::new(0x34, 0x65, 0xa4));
    assert_eq!(light.syntax.comment, Rgb::new(0x55, 0x57, 0x53));
    let light_palette = ReadPalette::derive_with_theme(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::WHITE,
        Rgb::new(0x1c, 0x71, 0xd8),
        false,
        ColorTheme::ZimLight,
    );
    assert_ne!(light_palette.heading, light_palette.link);
    assert!(light_palette.link.contrast_ratio(light_palette.background) >= BODY_TEXT_MIN_CONTRAST);

    let dark = super::themes::named_spec(ColorTheme::ZimDark).expect("named Zim Dark theme");
    assert_eq!(dark.polarity, ThemePolarity::Dark);
    assert_eq!(dark.page_background, Rgb::new(0x2e, 0x34, 0x36));
    assert_eq!(dark.page_ink, Rgb::new(0xee, 0xee, 0xec));
    assert_eq!(dark.code_surface, Rgb::new(0x3d, 0x42, 0x44));
    assert_eq!(dark.code_block_surface, Rgb::new(0x23, 0x28, 0x2a));
    assert_eq!(dark.code_block_ink, Rgb::new(0xd3, 0xd7, 0xcf));
    assert_eq!(dark.heading, Rgb::new(0x73, 0xd2, 0x16));
    assert_eq!(dark.link, Rgb::new(0x72, 0x9f, 0xcf));
    assert_eq!(dark.task_checked, Rgb::new(0x73, 0xd2, 0x16));
    assert_eq!(dark.task_unchecked, Rgb::new(0xef, 0x29, 0x29));
    assert_eq!(dark.syntax.keyword, Rgb::new(0xef, 0x29, 0x29));
    assert_eq!(dark.syntax.type_name, Rgb::new(0xad, 0x7f, 0xa8));
    assert_eq!(dark.syntax.function, Rgb::new(0xfc, 0xaf, 0x3e));
    assert_eq!(dark.syntax.string, Rgb::new(0x8a, 0xe2, 0x34));
    assert_eq!(dark.syntax.number, Rgb::new(0x72, 0x9f, 0xcf));
    assert_eq!(dark.syntax.comment, Rgb::new(0xba, 0xbd, 0xb6));
    let dark_palette = ReadPalette::derive_with_theme(
        Rgb::new(0xf6, 0xf6, 0xf6),
        Rgb::new(0x1d, 0x1d, 0x1d),
        Rgb::new(0x78, 0xae, 0xff),
        false,
        ColorTheme::ZimDark,
    );
    assert_ne!(dark_palette.heading, dark_palette.link);
    assert!(dark_palette.link.contrast_ratio(dark_palette.background) >= BODY_TEXT_MIN_CONTRAST);
}

#[test]
fn high_contrast_flattens_decorative_roles_but_keeps_non_color_cues() {
    let foreground = Rgb::new(0xff, 0xff, 0xff);
    let background = Rgb::BLACK;
    let palette = ReadPalette::derive(foreground, background, Rgb::new(0x35, 0x84, 0xe4), true);
    assert_eq!(palette.ink, foreground);
    assert_eq!(palette.secondary_ink, foreground);
    assert_eq!(palette.heading, foreground);
    assert_eq!(palette.secondary_heading, foreground);
    assert_eq!(palette.link, foreground);
    assert_eq!(palette.broken_link, foreground);
    assert!(palette.link_uses_underline());
    assert!(palette.broken_link_uses_distinct_underline());
    assert_eq!(palette.code_surface, background);
    assert_eq!(palette.code_block_surface, background);
    assert_eq!(palette.code_block_ink, foreground);
    assert_eq!(palette.rule, foreground);
    assert_eq!(palette.task_checked, foreground);
    assert_eq!(palette.task_unchecked, foreground);
    for role in [
        SyntaxRole::Keyword,
        SyntaxRole::Type,
        SyntaxRole::Function,
        SyntaxRole::String,
        SyntaxRole::Number,
        SyntaxRole::Comment,
    ] {
        assert_eq!(palette.syntax.color(role), foreground);
        assert_eq!(role.name(), format!("{role:?}").to_ascii_lowercase());
    }
    assert!(palette.decorative_surfaces_flattened());
    assert!(palette.rule_uses_full_foreground());
    assert!(palette.link_uses_underline());
    assert!(palette.code_uses_monospace());
}

#[test]
fn automatic_broken_link_stays_distinct_when_accent_matches_broken_anchor() {
    let background = Rgb::WHITE;
    let accent = Rgb::new(0xd5, 0x5e, 0x00);
    let palette = ReadPalette::derive(Rgb::new(0x20, 0x20, 0x20), background, accent, false);
    assert!(palette.broken_link.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.link.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert_ne!(palette.broken_link, palette.link);
}
