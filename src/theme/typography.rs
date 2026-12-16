//! Semantic Read-view typography scale, text roles, and spacing tokens.

/// Relative scale for body text.
pub const BODY_SCALE: f64 = 1.0;
/// Relative scale for level-one headings.
pub const H1_SCALE: f64 = 1.75;
/// Relative scale for level-two headings.
pub const H2_SCALE: f64 = 1.4;
/// Relative scale for level-three headings.
pub const H3_SCALE: f64 = 1.2;
/// Relative scale for level-four through level-six headings.
pub const DEEP_HEADING_SCALE: f64 = 1.0;
/// Relative scale for inline code spans.
pub const CODE_SPAN_SCALE: f64 = 0.9;
/// Relative scale for block code.
pub const CODE_BLOCK_SCALE: f64 = 0.88;
/// Line-height factor applied to Read-view body text.
pub const BODY_LINE_HEIGHT: f64 = 1.5;

/// Targeted maximum reading-column width in logical pixels.
pub const READ_MEASURE_WIDTH: i32 = 600;
/// Horizontal page margin inside the Read view in logical pixels.
pub const READ_HORIZONTAL_MARGIN: i32 = 28;
/// Vertical page margin inside the Read view in logical pixels.
pub const READ_VERTICAL_MARGIN: i32 = 36;

/// Default body font size in logical pixels when no system size is available.
pub const DEFAULT_BODY_FONT_SIZE: f64 = 16.0;
/// Relative scale for inline math formulas.
pub const MATH_INLINE_SCALE: f64 = 1.0;
/// Relative scale for display math formulas.
pub const MATH_DISPLAY_SCALE: f64 = 1.15;

/// Semantic weight token used by Read-view text roles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextWeight {
    /// Regular body weight (`400`).
    Normal,
    /// Medium weight (`500`) used for non-italic emphasis fallback and deep headings.
    Medium,
    /// Semibold weight (`600`) used for H4 and H5 when available.
    Semibold,
    /// Bold weight (`700`) used for strong emphasis and H1–H3.
    Bold,
}

impl TextWeight {
    /// Returns the numeric OpenType/Pango weight value.
    #[must_use]
    pub const fn numeric(self) -> u16 {
        match self {
            Self::Normal => 400,
            Self::Medium => 500,
            Self::Semibold => 600,
            Self::Bold => 700,
        }
    }
}

/// Semantic color role for a text treatment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InkRole {
    /// Primary body ink.
    Primary,
    /// Secondary ink for list markers, quotes, and emphasis.
    Secondary,
    /// Primary blue-tinted heading ink.
    Heading,
    /// Muted blue-tinted heading ink for deep heading levels.
    HeadingSecondary,
}

/// Semantic syntax-highlighting role for a code token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SyntaxRole {
    /// Language keyword or control-flow keyword.
    Keyword,
    /// Built-in or declared type name.
    Type,
    /// Function or macro name.
    Function,
    /// String, character, or template literal.
    String,
    /// Numeric literal.
    Number,
    /// Line or block comment.
    Comment,
}

impl SyntaxRole {
    /// Returns the stable kebab-case identifier used in GTK tag names.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Keyword => "keyword",
            Self::Type => "type",
            Self::Function => "function",
            Self::String => "string",
            Self::Number => "number",
            Self::Comment => "comment",
        }
    }
}

/// Resolved sizing and weight treatment for one heading level.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HeadingStyle {
    /// Scale relative to the system body font size.
    pub scale: f64,
    /// Font weight token.
    pub weight: TextWeight,
    /// Semantic ink role.
    pub ink: InkRole,
}

/// Resolved emphasis treatment that avoids italic and oblique faces.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmphasisStyle {
    /// Always `false`: emphasis never uses italic or oblique faces.
    pub italic: bool,
    /// Weight token distinguishing emphasis from regular body text.
    pub weight: TextWeight,
    /// Semantic ink role distinguishing emphasis from strong text.
    pub ink: InkRole,
}

/// Semantic style role attached to Read-view content.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadRole {
    /// Plain body text.
    Body,
    /// Heading with a level from 1 through 6.
    Heading(u8),
    /// Emphasized text.
    Emphasis,
    /// Strongly emphasized text.
    Strong,
    /// Inline code.
    CodeSpan,
    /// Block-level code.
    CodeBlock,
    /// Block quote nesting depth starting at 1.
    BlockQuote(usize),
    /// List item marker.
    ListMarker,
    /// List nesting depth starting at 0.
    ListDepth(usize),
    /// Link text.
    Link,
    /// Task-list checkbox marker with its checked state.
    TaskMarker(bool),
    /// Syntax-highlighted code token.
    Syntax(SyntaxRole),
    /// Thematic horizontal rule.
    Rule,
}

/// Concrete Read-view typography tokens scaled from a system body font size.
///
/// ```
/// use cartapacio::theme::{ReadTypography, TextWeight};
///
/// let tokens = ReadTypography::new(16.0);
/// assert_eq!(tokens.heading_pixel_size(1), 28.0);
/// assert_eq!(tokens.heading_style(4).weight, TextWeight::Semibold);
/// assert!(tokens.heading_spacing_above(2) > tokens.heading_spacing_below(2));
/// ```
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ReadTypography {
    body_font_size: f64,
}

impl ReadTypography {
    /// Creates tokens from an effective body font size in logical pixels.
    ///
    /// Non-finite or non-positive values fall back to
    /// [`DEFAULT_BODY_FONT_SIZE`].
    #[must_use]
    pub fn new(body_font_size: f64) -> Self {
        let body_font_size = if body_font_size.is_finite() && body_font_size > 0.0 {
            body_font_size
        } else {
            DEFAULT_BODY_FONT_SIZE
        };
        Self { body_font_size }
    }

    /// Returns the effective body font size in logical pixels.
    #[must_use]
    pub const fn body_font_size(self) -> f64 {
        self.body_font_size
    }

    /// Returns the relative heading scale for levels 1 through 6.
    ///
    /// Levels 1–3 use distinct larger steps; levels 4–6 remain at body scale
    /// and are distinguished by weight and ink instead.
    #[must_use]
    pub const fn heading_scale(level: u8) -> f64 {
        match level {
            1 => H1_SCALE,
            2 => H2_SCALE,
            3 => H3_SCALE,
            _ => DEEP_HEADING_SCALE,
        }
    }

    /// Returns the semantic style treatment for a heading level.
    #[must_use]
    pub const fn heading_style(&self, level: u8) -> HeadingStyle {
        let scale = Self::heading_scale(level);
        let (weight, ink) = match level {
            1..=3 => (TextWeight::Bold, InkRole::Heading),
            4 => (TextWeight::Semibold, InkRole::Heading),
            5 => (TextWeight::Semibold, InkRole::HeadingSecondary),
            _ => (TextWeight::Medium, InkRole::HeadingSecondary),
        };
        HeadingStyle { scale, weight, ink }
    }

    /// Returns the concrete heading size in logical pixels.
    #[must_use]
    pub fn heading_pixel_size(self, level: u8) -> f64 {
        self.body_font_size * Self::heading_scale(level)
    }

    /// Returns the GNOME HIG-aligned emphasis treatment.
    ///
    /// Italic and oblique faces are avoided even when the system family
    /// provides one. Emphasis uses medium weight in secondary ink, which
    /// remains distinct from bold primary-ink strong text without relying on
    /// a synthetic oblique face.
    #[must_use]
    pub const fn emphasis_style(_italic_available: bool) -> EmphasisStyle {
        EmphasisStyle {
            italic: false,
            weight: TextWeight::Medium,
            ink: InkRole::Secondary,
        }
    }

    /// Returns the scale factor applied to inline formulas.
    #[must_use]
    pub const fn math_scale(display: bool) -> f64 {
        if display {
            MATH_DISPLAY_SCALE
        } else {
            MATH_INLINE_SCALE
        }
    }

    /// Returns the effective math font size in logical pixels.
    #[must_use]
    pub fn math_font_size(self, display: bool) -> f64 {
        self.body_font_size * Self::math_scale(display)
    }

    /// Returns the inline code size in logical pixels.
    #[must_use]
    pub fn code_span_pixel_size(self) -> f64 {
        self.body_font_size * CODE_SPAN_SCALE
    }

    /// Returns the block code size in logical pixels.
    #[must_use]
    pub fn code_block_pixel_size(self) -> f64 {
        self.body_font_size * CODE_BLOCK_SCALE
    }

    /// Returns the body line-height factor.
    #[must_use]
    pub const fn line_height(self) -> f64 {
        BODY_LINE_HEIGHT
    }

    /// Returns the targeted reading-column width in logical pixels.
    #[must_use]
    pub const fn measure(self) -> i32 {
        READ_MEASURE_WIDTH
    }

    /// Returns the horizontal page margin in logical pixels.
    #[must_use]
    pub const fn horizontal_margin(self) -> i32 {
        READ_HORIZONTAL_MARGIN
    }

    /// Returns the vertical page margin in logical pixels.
    #[must_use]
    pub const fn vertical_margin(self) -> i32 {
        READ_VERTICAL_MARGIN
    }

    /// Converts an em-relative spacing token into rounded logical pixels.
    #[must_use]
    pub fn spacing_em(self, em: f64) -> i32 {
        rounded_spacing(self.body_font_size * em)
    }

    /// Returns space above a heading level in logical pixels.
    #[must_use]
    pub fn heading_spacing_above(self, level: u8) -> i32 {
        let em = match level {
            1 => 1.6,
            2 => 1.35,
            3 => 1.15,
            4 => 1.0,
            5 => 0.9,
            _ => 0.8,
        };
        self.spacing_em(em)
    }

    /// Returns space below a heading level in logical pixels.
    #[must_use]
    pub fn heading_spacing_below(self, level: u8) -> i32 {
        let em = match level {
            1 => 0.6,
            2 => 0.5,
            3 => 0.4,
            4 => 0.35,
            5 => 0.3,
            _ => 0.25,
        };
        self.spacing_em(em)
    }

    /// Returns additional spacing below body paragraphs in logical pixels.
    #[must_use]
    pub fn paragraph_spacing(self) -> i32 {
        self.spacing_em(0.35)
    }

    /// Returns spacing around block-level code and embedded blocks.
    #[must_use]
    pub fn block_spacing(self) -> i32 {
        self.spacing_em(0.6)
    }

    /// Returns spacing around a thematic rule.
    #[must_use]
    pub fn rule_spacing(self) -> i32 {
        self.spacing_em(0.9)
    }

    /// Returns the inset for one block-quote nesting depth.
    #[must_use]
    pub fn quote_indent(self, depth: usize) -> i32 {
        let depth = i32::try_from(depth).unwrap_or(i32::MAX);
        self.spacing_em(1.25).saturating_mul(depth)
    }

    /// Returns the hanging indent of a list item.
    #[must_use]
    pub fn list_hanging_indent(self) -> i32 {
        self.spacing_em(1.25)
    }

    /// Returns the left margin for a list nesting depth.
    #[must_use]
    pub fn list_left_margin(self, depth: usize) -> i32 {
        let depth = i32::try_from(depth).unwrap_or(i32::MAX);
        self.spacing_em(1.5)
            .saturating_mul(depth)
            .saturating_add(self.list_hanging_indent())
    }

    /// Returns the block inset for code and quote blocks.
    #[must_use]
    pub fn block_inset(self) -> i32 {
        self.spacing_em(0.85)
    }

    /// Returns the marker width used by quote rule widgets.
    #[must_use]
    pub fn quote_rule_width(self) -> i32 {
        let scaled = (self.body_font_size * 0.2).round();
        rounded_spacing(scaled).clamp(2, 4)
    }

    /// Returns the thickness of a thematic horizontal rule.
    #[must_use]
    pub const fn rule_thickness(self, high_contrast: bool) -> i32 {
        if high_contrast { 2 } else { 1 }
    }
}

/// Rounds a positive spacing value to logical pixels.
#[allow(clippy::cast_possible_truncation)]
fn rounded_spacing(value: f64) -> i32 {
    if !value.is_finite() || value <= 0.0 {
        return 0;
    }
    value.round().clamp(0.0, f64::from(i32::MAX)) as i32
}
