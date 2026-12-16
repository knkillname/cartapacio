//! Named Markdown Read-view color themes.
//!
//! Reading themes affect only the rendered Markdown content: headings, task
//! markers, code-block surfaces, and syntax token colors. Application widgets
//! continue to use libadwaita styling. Every named theme is contrast-checked
//! against the active page or code surface by the palette derivation, and
//! high-contrast mode overrides reading themes completely.

use super::color::Rgb;
use super::palette::SyntaxPalette;

/// Selectable Markdown Read-view color theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Hash)]
pub enum ReadingTheme {
    /// Built-in colorblind-safe palette derived from the active system theme.
    #[default]
    ColorblindSafe,
    /// Monokai-inspired syntax palette on a dark code surface.
    Monokai,
    /// Dracula-inspired syntax palette on a dark code surface.
    Dracula,
    /// GitHub-inspired light syntax palette.
    GitHubLight,
    /// GitHub-inspired dark syntax palette.
    GitHubDark,
    /// IDLE Classic-inspired light syntax palette.
    IdleClassic,
}

/// All supported reading themes in Preferences display order.
pub const READING_THEMES: [ReadingTheme; 6] = [
    ReadingTheme::ColorblindSafe,
    ReadingTheme::Monokai,
    ReadingTheme::Dracula,
    ReadingTheme::GitHubLight,
    ReadingTheme::GitHubDark,
    ReadingTheme::IdleClassic,
];

impl ReadingTheme {
    /// Returns the stable identifier persisted in `preferences.conf`.
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::ColorblindSafe => "colorblind-safe",
            Self::Monokai => "monokai",
            Self::Dracula => "dracula",
            Self::GitHubLight => "github-light",
            Self::GitHubDark => "github-dark",
            Self::IdleClassic => "idle-classic",
        }
    }

    /// Parses a persisted theme identifier, returning `None` for unknown values.
    #[must_use]
    pub fn from_id(value: &str) -> Option<Self> {
        match value {
            "colorblind-safe" => Some(Self::ColorblindSafe),
            "monokai" => Some(Self::Monokai),
            "dracula" => Some(Self::Dracula),
            "github-light" => Some(Self::GitHubLight),
            "github-dark" => Some(Self::GitHubDark),
            "idle-classic" => Some(Self::IdleClassic),
            _ => None,
        }
    }

    /// Returns the user-facing label shown in Preferences.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::ColorblindSafe => "Colorblind-safe",
            Self::Monokai => "Monokai",
            Self::Dracula => "Dracula",
            Self::GitHubLight => "GitHub Light",
            Self::GitHubDark => "GitHub Dark",
            Self::IdleClassic => "IDLE Classic",
        }
    }
}

/// Static semantic colors for one named reading theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct ThemeSpec {
    /// Background surface behind code blocks.
    pub(super) code_block_surface: Rgb,
    /// Base plain-code ink before contrast enforcement.
    pub(super) code_block_ink: Rgb,
    /// Heading color anchor before page-background contrast enforcement.
    pub(super) heading: Rgb,
    /// Completed-task marker anchor before contrast enforcement.
    pub(super) task_checked: Rgb,
    /// Pending-task marker anchor before contrast enforcement.
    pub(super) task_unchecked: Rgb,
    /// Syntax token color anchors before code-surface contrast enforcement.
    pub(super) syntax: SyntaxPalette,
}

/// Returns the static color specification for a non-default reading theme.
pub(super) const fn named_spec(theme: ReadingTheme) -> Option<ThemeSpec> {
    match theme {
        ReadingTheme::ColorblindSafe => None,
        ReadingTheme::Monokai => Some(ThemeSpec {
            code_block_surface: Rgb::new(0x27, 0x28, 0x22),
            code_block_ink: Rgb::new(0xf8, 0xf8, 0xf2),
            heading: Rgb::new(0x66, 0xd9, 0xef),
            task_checked: Rgb::new(0xa6, 0xe2, 0x2e),
            task_unchecked: Rgb::new(0xf9, 0x26, 0x72),
            syntax: SyntaxPalette {
                keyword: Rgb::new(0xf9, 0x26, 0x72),
                type_name: Rgb::new(0x66, 0xd9, 0xef),
                function: Rgb::new(0xa6, 0xe2, 0x2e),
                string: Rgb::new(0xe6, 0xdb, 0x74),
                number: Rgb::new(0xae, 0x81, 0xff),
                comment: Rgb::new(0x75, 0x71, 0x5e),
            },
        }),
        ReadingTheme::Dracula => Some(ThemeSpec {
            code_block_surface: Rgb::new(0x28, 0x2a, 0x36),
            code_block_ink: Rgb::new(0xf8, 0xf8, 0xf2),
            heading: Rgb::new(0x8b, 0xe9, 0xfd),
            task_checked: Rgb::new(0x50, 0xfa, 0x7b),
            task_unchecked: Rgb::new(0xff, 0x55, 0x55),
            syntax: SyntaxPalette {
                keyword: Rgb::new(0xff, 0x79, 0xc6),
                type_name: Rgb::new(0x8b, 0xe9, 0xfd),
                function: Rgb::new(0x50, 0xfa, 0x7b),
                string: Rgb::new(0xf1, 0xfa, 0x8c),
                number: Rgb::new(0xbd, 0x93, 0xf9),
                comment: Rgb::new(0x62, 0x72, 0xa4),
            },
        }),
        ReadingTheme::GitHubLight => Some(ThemeSpec {
            code_block_surface: Rgb::new(0xf6, 0xf8, 0xfa),
            code_block_ink: Rgb::new(0x1f, 0x23, 0x28),
            heading: Rgb::new(0x09, 0x69, 0xda),
            task_checked: Rgb::new(0x1a, 0x7f, 0x37),
            task_unchecked: Rgb::new(0xcf, 0x22, 0x2e),
            syntax: SyntaxPalette {
                keyword: Rgb::new(0xcf, 0x22, 0x2e),
                type_name: Rgb::new(0x95, 0x38, 0x00),
                function: Rgb::new(0x82, 0x50, 0xdf),
                string: Rgb::new(0x0a, 0x30, 0x69),
                number: Rgb::new(0x05, 0x50, 0xae),
                comment: Rgb::new(0x6e, 0x77, 0x81),
            },
        }),
        ReadingTheme::GitHubDark => Some(ThemeSpec {
            code_block_surface: Rgb::new(0x0d, 0x11, 0x17),
            code_block_ink: Rgb::new(0xe6, 0xed, 0xf3),
            heading: Rgb::new(0x58, 0xa6, 0xff),
            task_checked: Rgb::new(0x3f, 0xb9, 0x50),
            task_unchecked: Rgb::new(0xf8, 0x51, 0x49),
            syntax: SyntaxPalette {
                keyword: Rgb::new(0xff, 0x7b, 0x72),
                type_name: Rgb::new(0xff, 0xa6, 0x57),
                function: Rgb::new(0xd2, 0xa8, 0xff),
                string: Rgb::new(0xa5, 0xd6, 0xff),
                number: Rgb::new(0x79, 0xc0, 0xff),
                comment: Rgb::new(0x8b, 0x94, 0x9e),
            },
        }),
        ReadingTheme::IdleClassic => Some(ThemeSpec {
            // Softened IDLE Classic white editor background keeps a visible block surface.
            code_block_surface: Rgb::new(0xf7, 0xf7, 0xf7),
            code_block_ink: Rgb::new(0x00, 0x00, 0x00),
            heading: Rgb::new(0x00, 0x00, 0xff),
            task_checked: Rgb::new(0x00, 0xaa, 0x00),
            task_unchecked: Rgb::new(0xdd, 0x00, 0x00),
            syntax: SyntaxPalette {
                keyword: Rgb::new(0xff, 0x77, 0x00),
                type_name: Rgb::new(0x90, 0x00, 0x90),
                function: Rgb::new(0x00, 0x00, 0xff),
                string: Rgb::new(0x00, 0xaa, 0x00),
                // IDLE Classic leaves numbers in normal ink; its console dark red keeps them distinct.
                number: Rgb::new(0x77, 0x00, 0x00),
                comment: Rgb::new(0xdd, 0x00, 0x00),
            },
        }),
    }
}
