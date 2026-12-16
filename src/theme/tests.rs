use super::{
    BODY_TEXT_MIN_CONTRAST, InkRole, LARGE_TEXT_MIN_CONTRAST, ReadPalette, ReadTypography, Rgb,
    TextWeight,
};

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
    assert_eq!(h4.ink, InkRole::Primary);
    assert_eq!(h5.ink, InkRole::Secondary);
    assert_eq!(h6.ink, InkRole::Secondary);
    assert_eq!(h6.weight, TextWeight::Medium);
}

#[test]
fn emphasis_uses_true_italic_or_a_non_bold_fallback_distinct_from_strong() {
    let italic = ReadTypography::emphasis_style(true);
    assert!(italic.italic);
    assert_eq!(italic.weight, TextWeight::Normal);
    assert_eq!(italic.ink, InkRole::Primary);

    let fallback = ReadTypography::emphasis_style(false);
    assert!(!fallback.italic);
    assert_eq!(fallback.weight, TextWeight::Medium);
    assert_eq!(fallback.ink, InkRole::Secondary);
    assert_ne!(fallback.weight, TextWeight::Bold);
    assert_ne!(fallback.weight, TextWeight::Normal);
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
fn light_and_dark_palette_derivations_meet_contrast_targets() {
    let light = ReadPalette::derive(
        Rgb::new(0x20, 0x20, 0x20),
        Rgb::WHITE,
        Rgb::new(0x1c, 0x71, 0xd8),
        false,
    );
    assert!(light.ink.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(light.secondary_ink.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(light.link.contrast_ratio(light.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(light.rule.contrast_ratio(light.background) >= LARGE_TEXT_MIN_CONTRAST);
    assert_ne!(light.secondary_ink, light.ink);
    assert_ne!(light.code_surface, light.background);

    let dark = ReadPalette::derive(
        Rgb::new(0xf6, 0xf6, 0xf6),
        Rgb::new(0x1d, 0x1d, 0x1d),
        Rgb::new(0x78, 0xae, 0xff),
        false,
    );
    assert!(dark.ink.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(dark.secondary_ink.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(dark.link.contrast_ratio(dark.background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(dark.rule.contrast_ratio(dark.background) >= LARGE_TEXT_MIN_CONTRAST);
    assert_ne!(dark.secondary_ink, dark.ink);
    assert_ne!(dark.code_surface, dark.background);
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
    assert!(palette.link.contrast_ratio(background) >= BODY_TEXT_MIN_CONTRAST);
    assert!(palette.rule.contrast_ratio(background) >= LARGE_TEXT_MIN_CONTRAST);
}

#[test]
fn high_contrast_flattens_decorative_roles_but_keeps_non_color_cues() {
    let foreground = Rgb::new(0xff, 0xff, 0xff);
    let background = Rgb::BLACK;
    let palette = ReadPalette::derive(foreground, background, Rgb::new(0x35, 0x84, 0xe4), true);
    assert_eq!(palette.ink, foreground);
    assert_eq!(palette.secondary_ink, foreground);
    assert_eq!(palette.link, foreground);
    assert_eq!(palette.code_surface, background);
    assert_eq!(palette.rule, foreground);
    assert!(palette.decorative_surfaces_flattened());
    assert!(palette.rule_uses_full_foreground());
    assert!(palette.link_uses_underline());
    assert!(palette.code_uses_monospace());
}
