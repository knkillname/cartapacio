//! Semantic Read-view palette derivation and high-contrast policy.

use super::color::{BODY_TEXT_MIN_CONTRAST, LARGE_TEXT_MIN_CONTRAST, Rgb};
use super::themes::{ReadingTheme, named_spec};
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

/// Resolved semantic colors for syntax-highlighted code tokens.
///
/// The base hues are selected from a colorblind-safe palette (Okabe-Ito) and
/// contrast-adjusted against the active code surface, so distinct token roles
/// remain distinguishable for common forms of color vision deficiency and meet
/// body-text contrast in light, dark, and custom themes.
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
/// The palette derives restrained roles from the active system foreground,
/// background, and accent colors while enforcing contrast thresholds. Headings,
/// syntax tokens, and task markers use colorblind-safe blue, orange, purple,
/// vermillion, and bluish-green hues. In high-contrast mode decorative surfaces
/// and semantic colors collapse to the system foreground and background, so
/// structure must remain legible through weight, underlines, shapes, borders,
/// and monospace styling.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadPalette {
    /// Primary text ink.
    pub ink: Rgb,
    /// Secondary text ink used for quotes, list markers, and emphasis.
    pub secondary_ink: Rgb,
    /// Blue-tinted heading color for H1–H4.
    pub heading: Rgb,
    /// Muted blue-tinted heading color for H5 and H6.
    pub secondary_heading: Rgb,
    /// Link accent color.
    pub link: Rgb,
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

/// Palette roles that vary by reading theme before page contrast enforcement.
struct ThemeRoles {
    heading: Rgb,
    task_checked: Rgb,
    task_unchecked: Rgb,
    code_block_surface: Rgb,
    code_block_ink: Rgb,
    syntax: SyntaxPalette,
}

/// Resolves reading-theme anchors for the active page and code surfaces.
fn derive_theme_roles(
    theme: ReadingTheme,
    code_surface: Rgb,
    ink: Rgb,
    secondary_ink: Rgb,
) -> ThemeRoles {
    if let Some(spec) = named_spec(theme) {
        let surface = spec.code_block_surface;
        return ThemeRoles {
            heading: spec.heading,
            task_checked: spec.task_checked,
            task_unchecked: spec.task_unchecked,
            code_block_surface: surface,
            code_block_ink: spec
                .code_block_ink
                .ensure_contrast(surface, BODY_TEXT_MIN_CONTRAST),
            syntax: ensure_syntax_contrast(spec.syntax, surface),
        };
    }
    let syntax = SyntaxPalette {
        keyword: SYNTAX_KEYWORD_BLUE.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        type_name: SYNTAX_TYPE_PURPLE.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        function: SYNTAX_FUNCTION_ORANGE.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        string: SYNTAX_STRING_GREEN.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        number: SYNTAX_NUMBER_VERMILLION.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        comment: secondary_ink.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
    };
    ThemeRoles {
        heading: HEADING_BLUE,
        task_checked: TASK_CHECK_GREEN,
        task_unchecked: TASK_CROSS_RED,
        code_block_surface: code_surface,
        code_block_ink: ink.ensure_contrast(code_surface, BODY_TEXT_MIN_CONTRAST),
        syntax,
    }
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
    /// default colorblind-safe reading theme.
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
            ReadingTheme::ColorblindSafe,
        )
    }

    /// Derives a semantic palette with an explicit Markdown reading theme.
    ///
    /// Page background, body ink, rules, links, and inline-code surfaces stay
    /// tied to the active system theme. Named reading themes override headings,
    /// task marker anchors, code-block surfaces, and syntax colors; every
    /// semantic color is contrast-checked against its active surface. In
    /// high-contrast mode the reading theme is ignored and all decorative roles
    /// flatten to the system foreground and background.
    ///
    /// ```
    /// use cartapacio::theme::{ReadPalette, ReadingTheme, Rgb};
    ///
    /// let light = Rgb::new(0xff, 0xff, 0xff);
    /// let mono = ReadPalette::derive_with_theme(
    ///     Rgb::new(0x20, 0x20, 0x20),
    ///     light,
    ///     Rgb::new(0x1c, 0x71, 0xd8),
    ///     false,
    ///     ReadingTheme::Monokai,
    /// );
    /// assert!(mono.code_block_ink.contrast_ratio(mono.code_block_surface) >= 4.5);
    /// ```
    #[must_use]
    pub fn derive_with_theme(
        foreground: Rgb,
        background: Rgb,
        accent: Rgb,
        high_contrast: bool,
        theme: ReadingTheme,
    ) -> Self {
        let ink = foreground.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        if high_contrast {
            return Self {
                ink,
                secondary_ink: ink,
                heading: ink,
                secondary_heading: ink,
                link: ink,
                code_surface: background,
                code_block_surface: background,
                code_block_ink: ink,
                rule: ink,
                background,
                syntax: SyntaxPalette::monochrome(ink),
                task_checked: ink,
                task_unchecked: ink,
                high_contrast: true,
            };
        }
        let secondary_ink = ink
            .blend_toward(background, 0.32)
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let link_accent = accent.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let code_surface = background.blend_toward(ink, 0.06);
        let rule = background
            .blend_toward(ink, 0.28)
            .ensure_contrast(background, LARGE_TEXT_MIN_CONTRAST);
        let ThemeRoles {
            heading: heading_anchor,
            task_checked: task_checked_anchor,
            task_unchecked: task_unchecked_anchor,
            code_block_surface,
            code_block_ink,
            syntax,
        } = derive_theme_roles(theme, code_surface, ink, secondary_ink);
        let heading = heading_anchor.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let secondary_heading = heading
            .blend_toward(background, 0.25)
            .ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let task_checked = task_checked_anchor.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        let task_unchecked =
            task_unchecked_anchor.ensure_contrast(background, BODY_TEXT_MIN_CONTRAST);
        Self {
            ink,
            secondary_ink,
            heading,
            secondary_heading,
            link: link_accent,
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
