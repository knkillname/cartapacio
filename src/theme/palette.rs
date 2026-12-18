//! Semantic Read-view palette derivation and high-contrast policy.

use super::color::{BODY_TEXT_MIN_CONTRAST, LARGE_TEXT_MIN_CONTRAST, Rgb};
use super::themes::{ColorTheme, ThemeSpec, named_spec};
use super::typography::{InkRole, SyntaxRole};

/// Blue-tinted heading anchor from the colorblind-safe Okabe-Ito palette.
const HEADING_BLUE: Rgb = Rgb::new(0x00, 0x72, 0xb2);
/// Bluish-green task completion anchor from the Okabe-Ito palette.
const TASK_CHECK_GREEN: Rgb = Rgb::new(0x00, 0x9e, 0x73);
/// Vermillion task pending anchor from the Okabe-Ito palette.
const TASK_CROSS_RED: Rgb = Rgb::new(0xd5, 0x5e, 0x00);
/// Colorblind-safe blue used as the keyword syntax anchor.
const SYNTAX_KEYWORD_BLUE: Rgb = Rgb::new(0x00, 0x72, 0xb2);
/// Colorblind-safe reddish purple used as the type syntax anchor.
const SYNTAX_TYPE_PURPLE: Rgb = Rgb::new(0xcc, 0x79, 0xa7);
/// Colorblind-safe orange used as the function syntax anchor.
const SYNTAX_FUNCTION_ORANGE: Rgb = Rgb::new(0xe6, 0x9f, 0x00);
/// Colorblind-safe bluish green used as the string syntax anchor.
const SYNTAX_STRING_GREEN: Rgb = Rgb::new(0x00, 0x9e, 0x73);
/// Colorblind-safe vermillion used as the number syntax anchor.
const SYNTAX_NUMBER_VERMILLION: Rgb = Rgb::new(0xd5, 0x5e, 0x00);
/// Colorblind-safe vermillion anchor for broken and pending links.
const BROKEN_LINK_VERMILLION: Rgb = Rgb::new(0xd5, 0x5e, 0x00);

/// Resolved semantic colors for syntax-highlighted code tokens.
///
/// The base hues are selected from a colorblind-safe palette (Okabe-Ito) for
/// Automatic or from the selected named theme, and contrast-adjusted against
/// the active code surface, so distinct token roles remain distinguishable for
/// common forms of color vision deficiency and meet body-text contrast in
/// light, dark, and custom themes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SyntaxPalette {
    /// Keyword and control-flow token color.
    pub keyword: Rgb,
    /// Type and class-name token color.
    pub type_name: Rgb,
    /// Function and macro-name token color.
    pub function: Rgb,
    /// String and character literal color.
    pub string: Rgb,
    /// Numeric literal color.
    pub number: Rgb,
    /// Comment color.
    pub comment: Rgb,
}

impl SyntaxPalette {
    /// Returns the resolved color for a semantic syntax role.
    #[must_use]
    pub const fn color(self, role: SyntaxRole) -> Rgb {
        match role {
            SyntaxRole::Keyword => self.keyword,
            SyntaxRole::Type => self.type_name,
            SyntaxRole::Function => self.function,
            SyntaxRole::String => self.string,
            SyntaxRole::Number => self.number,
            SyntaxRole::Comment => self.comment,
        }
    }

    /// Builds the flattened high-contrast token palette.
    const fn monochrome(ink: Rgb) -> Self {
        Self {
            keyword: ink,
            type_name: ink,
            function: ink,
            string: ink,
            number: ink,
            comment: ink,
        }
    }
}

/// Resolved Read-view semantic color palette.
///
/// Automatic derives restrained roles from the active system foreground,
/// background, and accent colors while enforcing contrast thresholds. Its
/// headings, syntax tokens, and task markers use colorblind-safe blue, orange,
/// purple, vermillion, and bluish-green hues. Named color themes supply their
/// own complete page and code palettes with contrast enforcement. In
/// high-contrast mode decorative surfaces and semantic colors collapse to the
/// active system foreground and background, so structure remains legible
/// through weight, underlines, shapes, borders, and monospace styling.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadPalette {
    /// Primary text ink.
    pub ink: Rgb,
    /// Secondary text ink used for quotes, list markers, and emphasis.
    pub secondary_ink: Rgb,
    /// Heading color for H1–H4.
    pub heading: Rgb,
    /// Secondary heading color for H5 and H6.
    pub secondary_heading: Rgb,
    /// Link accent color.
    pub link: Rgb,
    /// Broken and pending link semantic color, distinct from [`Self::link`].
    pub broken_link: Rgb,
    /// Subtle surface used behind inline code and diagram fills.
    pub code_surface: Rgb,
    /// Surface used behind fenced or indented code blocks.
    pub code_block_surface: Rgb,
    /// Plain-code ink used on [`Self::code_block_surface`].
    pub code_block_ink: Rgb,
    /// Border and horizontal rule color.
    pub rule: Rgb,
    /// Active page background.
    pub background: Rgb,
    /// Semantic syntax-token colors.
    pub syntax: SyntaxPalette,
    /// Completed task checkbox color (green checkmark).
    pub task_checked: Rgb,
    /// Pending task checkbox color (red cross).
    pub task_unchecked: Rgb,
    /// Whether high-contrast decoration flattening is active.
    pub high_contrast: bool,
}

/// Derives secondary ink blended toward the page background with contrast enforcement.
fn derive_secondary_ink(ink: Rgb, background: Rgb) -> Rgb {
    ink.blend_toward(background, 0.32)
        .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST)
}

/// Derives the muted secondary heading color with contrast enforcement.
fn derive_secondary_heading(heading: Rgb, background: Rgb) -> Rgb {
    heading
        .blend_toward(background, 0.25)
        .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST)
}

/// Derives a contrast-checked broken-link color distinct from the available link color.
fn derive_broken_link(anchor: Rgb, link: Rgb, background: Rgb) -> Rgb {
    let candidate = anchor.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
    if candidate != link {
        return candidate;
    }
    let target = if background.relative_luminance() >= 0.5 {
        Rgb::BLACK
    } else {
        Rgb::WHITE
    };
    for step in [0.25, 0.5, 0.75, 1.0] {
        let adjusted = candidate
            .blend_toward(target, step)
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        if adjusted != link {
            return adjusted;
        }
    }
    candidate
}

/// Derives the structural rule color against the active page background.
fn derive_rule(background: Rgb, ink: Rgb) -> Rgb {
    background
        .blend_toward(ink, 0.28)
        .ensure_contrast(background, LARGE_TEXT_MIN_CONTRAST)
}

/// Brings every syntax token color up to body-text contrast on `surface`.
fn ensure_syntax_contrast(syntax: SyntaxPalette, surface: Rgb) -> SyntaxPalette {
    SyntaxPalette {
        keyword: syntax
            .keyword
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
        type_name: syntax
            .type_name
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
        function: syntax
            .function
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
        string: syntax
            .string
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
        number: syntax
            .number
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
        comment: syntax
            .comment
            .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
    }
}

impl ReadPalette {
    /// Derives a semantic palette from explicit theme colors using the
    /// default Automatic color theme.
    ///
    /// ```
    /// use cartapacio::theme::{ReadPalette, Rgb, SyntaxRole};
    ///
    /// let palette = ReadPalette::derive(
    ///     Rgb::new(0x20, 0x20, 0x20),
    ///     Rgb::new(0xff, 0xff, 0xff),
    ///     Rgb::new(0x1c, 0x71, 0xd8),
    ///     false,
    /// );
    /// assert!(palette.ink.contrast_ratio(palette.background) >= 4.5);
    /// assert!(palette.heading.contrast_ratio(palette.background) >= 4.5);
    /// assert!(
    ///     palette
    ///         .syntax
    ///         .color(SyntaxRole::Keyword)
    ///         .contrast_ratio(palette.code_block_surface)
    ///         >= 4.5
    /// );
    /// assert!(!palette.high_contrast);
    /// ```
    #[must_use]
    pub fn derive(foreground: Rgb, background: Rgb, accent: Rgb, high_contrast: bool) -> Self {
        Self::derive_with_theme(
            foreground,
            background,
            accent,
            high_contrast,
            ColorTheme::Automatic,
        )
    }

    /// Derives a semantic palette for an explicit color theme.
    ///
    /// Automatic keeps the page background, body ink, rules, links, and
    /// inline-code surface tied to the active system theme while deriving the
    /// colorblind-safe semantic roles. Named themes supply their complete page
    /// and code palettes; every semantic color is contrast-checked against its
    /// active surface. In high-contrast mode the color theme is ignored and
    /// all decorative roles flatten to the active foreground and background.
    ///
    /// ```
    /// use cartapacio::theme::{ColorTheme, ReadPalette, Rgb};
    ///
    /// let mono = ReadPalette::derive_with_theme(
    ///     Rgb::new(0x20, 0x20, 0x20),
    ///     Rgb::new(0xff, 0xff, 0xff),
    ///     Rgb::new(0x1c, 0x71, 0xd8),
    ///     false,
    ///     ColorTheme::Monokai,
    /// );
    /// assert_eq!(mono.background, Rgb::new(0x27, 0x28, 0x22));
    /// assert!(mono.code_block_ink.contrast_ratio(mono.code_block_surface) >= 4.5);
    /// ```
    #[must_use]
    pub fn derive_with_theme(
        foreground: Rgb,
        background: Rgb,
        accent: Rgb,
        high_contrast: bool,
        theme: ColorTheme,
    ) -> Self {
        if high_contrast {
            return Self::flattened(foreground, background);
        }
        if let Some(spec) = named_spec(theme) {
            return Self::named(spec);
        }
        Self::automatic(foreground, background, accent)
    }

    /// Builds the flattened high-contrast palette from active scheme colors.
    fn flattened(foreground: Rgb, background: Rgb) -> Self {
        let ink = foreground.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        Self {
            ink,
            secondary_ink: ink,
            heading: ink,
            secondary_heading: ink,
            link: ink,
            broken_link: ink,
            code_surface: background,
            code_block_surface: background,
            code_block_ink: ink,
            rule: ink,
            background,
            syntax: SyntaxPalette::monochrome(ink),
            task_checked: ink,
            task_unchecked: ink,
            high_contrast: true,
        }
    }

    /// Derives the Automatic colorblind-safe palette from system colors.
    fn automatic(foreground: Rgb, background: Rgb, accent: Rgb) -> Self {
        let ink = foreground.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let secondary_ink = derive_secondary_ink(ink, background);
        let link_accent = accent.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let code_surface = background.blend_toward(ink, 0.06);
        let rule = derive_rule(background, ink);
        let syntax = ensure_syntax_contrast(
            SyntaxPalette {
                keyword: SYNTAX_KEYWORD_BLUE,
                type_name: SYNTAX_TYPE_PURPLE,
                function: SYNTAX_FUNCTION_ORANGE,
                string: SYNTAX_STRING_GREEN,
                number: SYNTAX_NUMBER_VERMILLION,
                comment: secondary_ink,
            },
            code_surface,
        );
        let heading = HEADING_BLUE.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let secondary_heading = derive_secondary_heading(heading, background);
        let task_checked = TASK_CHECK_GREEN.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let task_unchecked = TASK_CROSS_RED.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let broken_link = derive_broken_link(BROKEN_LINK_VERMILLION, link_accent, background);
        Self {
            ink,
            secondary_ink,
            heading,
            secondary_heading,
            link: link_accent,
            broken_link,
            code_surface,
            code_block_surface: code_surface,
            code_block_ink: ink.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
            rule,
            background,
            syntax,
            task_checked,
            task_unchecked,
            high_contrast: false,
        }
    }

    /// Resolves a complete named theme palette with contrast enforcement.
    fn named(spec: ThemeSpec) -> Self {
        let background = spec.page_background;
        let ink = spec
            .page_ink
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let secondary_ink = derive_secondary_ink(ink, background);
        let heading = spec
            .heading
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let secondary_heading = derive_secondary_heading(heading, background);
        let link_color = spec
            .link
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let rule = derive_rule(background, ink);
        let code_surface = spec.code_surface;
        let code_block_surface = spec.code_block_surface;
        let code_block_ink = spec
            .code_block_ink
            .ensure_contrast(code_block_surface, BODY_TEXT_MIN_CONTRAST);
        let syntax = ensure_syntax_contrast(spec.syntax, code_block_surface);
        let task_checked = spec
            .task_checked
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let task_unchecked = spec
            .task_unchecked
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let broken_link = derive_broken_link(spec.task_unchecked, link_color, background);
        Self {
            ink,
            secondary_ink,
            heading,
            secondary_heading,
            link: link_color,
            broken_link,
            code_surface,
            code_block_surface,
            code_block_ink,
            rule,
            background,
            syntax,
            task_checked,
            task_unchecked,
            high_contrast: false,
        }
    }

    /// Returns the resolved ink color for a semantic text role.
    #[must_use]
    pub const fn ink(self, role: InkRole) -> Rgb {
        match role {
            InkRole::Primary => self.ink,
            InkRole::Secondary => self.secondary_ink,
            InkRole::Heading => self.heading,
            InkRole::HeadingSecondary => self.secondary_heading,
        }
    }

    /// Links always keep an underline cue in addition to accent color.
    #[must_use]
    pub const fn link_uses_underline(self) -> bool {
        true
    }

    /// Broken links keep a distinct non-color underline cue in every theme,
    /// including high contrast where semantic colors flatten to the foreground.
    #[must_use]
    pub const fn broken_link_uses_distinct_underline(self) -> bool {
        true
    }

    /// Code always keeps a monospace cue in addition to its surface.
    #[must_use]
    pub const fn code_uses_monospace(self) -> bool {
        true
    }

    /// High-contrast rules use the full foreground color instead of a subtle tint.
    #[must_use]
    pub const fn rule_uses_full_foreground(self) -> bool {
        self.high_contrast
    }

    /// Reports whether decorative tints are flattened to foreground/background.
    #[must_use]
    pub const fn decorative_surfaces_flattened(self) -> bool {
        self.high_contrast
    }
}
