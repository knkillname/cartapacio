//! App-wide color themes and their light or dark polarity metadata.
//!
//! Automatic follows the active system Adwaita light or dark style and keeps
//! the colorblind-safe semantic roles. Named themes style the complete Read
//! view page (background, ink, headings, tasks, rules, code surfaces, and
//! syntax tokens) and declare a fixed light or dark polarity that the GTK
//! adapter applies to the whole application. Every named theme is
//! contrast-checked against its active page or code surface by palette
//! derivation, and high-contrast mode overrides named themes completely.

use crate::i18n::t;

use super::color::Rgb;
use super::palette::SyntaxPalette;

/// Fixed light or dark application polarity declared by a named color theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ThemePolarity {
    /// Force the light libadwaita color scheme.
    Light,
    /// Force the dark libadwaita color scheme.
    Dark,
}

/// Selectable app-wide color theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Hash)]
pub enum ColorTheme {
    /// Built-in colorblind-safe palette following the active system theme.
    #[default]
    Automatic,
    /// Monokai-inspired dark palette.
    Monokai,
    /// Dracula-inspired dark palette.
    Dracula,
    /// GitHub-inspired light palette.
    GitHubLight,
    /// GitHub-inspired dark palette.
    GitHubDark,
    /// IDLE New-inspired light palette.
    IdleNew,
    /// IDLE Dark-inspired dark palette.
    IdleDark,
    /// Solarized Light palette.
    SolarizedLight,
    /// Solarized Dark palette.
    SolarizedDark,
    /// Gruvbox Light palette.
    GruvboxLight,
    /// Gruvbox Dark palette.
    GruvboxDark,
    /// One Light palette.
    OneLight,
    /// One Dark palette.
    OneDark,
    /// Zim Desktop Wiki-inspired light Tango palette.
    ZimLight,
    /// Zim Desktop Wiki-inspired dark Tango palette.
    ZimDark,
}

/// All supported color themes in canonical alphabetical order.
///
/// Preferences sorts them again by the active localized label so translated
/// names remain alphabetical as well.
pub const COLOR_THEMES: [ColorTheme; 15] = [
    ColorTheme::Automatic,
    ColorTheme::Dracula,
    ColorTheme::GitHubDark,
    ColorTheme::GitHubLight,
    ColorTheme::GruvboxDark,
    ColorTheme::GruvboxLight,
    ColorTheme::IdleDark,
    ColorTheme::IdleNew,
    ColorTheme::Monokai,
    ColorTheme::OneDark,
    ColorTheme::OneLight,
    ColorTheme::SolarizedDark,
    ColorTheme::SolarizedLight,
    ColorTheme::ZimDark,
    ColorTheme::ZimLight,
];

impl ColorTheme {
    /// Returns the stable identifier persisted in `preferences.conf`.
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::Automatic => "automatic",
            Self::Monokai => "monokai",
            Self::Dracula => "dracula",
            Self::GitHubLight => "github-light",
            Self::GitHubDark => "github-dark",
            Self::IdleNew => "idle-new",
            Self::IdleDark => "idle-dark",
            Self::SolarizedLight => "solarized-light",
            Self::SolarizedDark => "solarized-dark",
            Self::GruvboxLight => "gruvbox-light",
            Self::GruvboxDark => "gruvbox-dark",
            Self::OneLight => "one-light",
            Self::OneDark => "one-dark",
            Self::ZimLight => "zim-light",
            Self::ZimDark => "zim-dark",
        }
    }

    /// Parses a persisted theme identifier, accepting legacy aliases.
    #[must_use]
    pub fn from_id(value: &str) -> Option<Self> {
        match value {
            "automatic" | "colorblind-safe" => Some(Self::Automatic),
            "monokai" => Some(Self::Monokai),
            "dracula" => Some(Self::Dracula),
            "github-light" => Some(Self::GitHubLight),
            "github-dark" => Some(Self::GitHubDark),
            "idle-new" | "idle-classic" => Some(Self::IdleNew),
            "idle-dark" => Some(Self::IdleDark),
            "solarized-light" => Some(Self::SolarizedLight),
            "solarized-dark" => Some(Self::SolarizedDark),
            "gruvbox-light" => Some(Self::GruvboxLight),
            "gruvbox-dark" => Some(Self::GruvboxDark),
            "one-light" => Some(Self::OneLight),
            "one-dark" => Some(Self::OneDark),
            "zim-light" => Some(Self::ZimLight),
            "zim-dark" => Some(Self::ZimDark),
            _ => None,
        }
    }

    /// Returns the user-facing label shown in Preferences.
    #[must_use]
    pub fn label(self) -> String {
        match self {
            Self::Automatic => t("Automatic"),
            Self::Monokai => t("Monokai"),
            Self::Dracula => t("Dracula"),
            Self::GitHubLight => t("GitHub Light"),
            Self::GitHubDark => t("GitHub Dark"),
            Self::IdleNew => t("IDLE New"),
            Self::IdleDark => t("IDLE Dark"),
            Self::SolarizedLight => t("Solarized Light"),
            Self::SolarizedDark => t("Solarized Dark"),
            Self::GruvboxLight => t("Gruvbox Light"),
            Self::GruvboxDark => t("Gruvbox Dark"),
            Self::OneLight => t("One Light"),
            Self::OneDark => t("One Dark"),
            Self::ZimLight => t("Zim Light"),
            Self::ZimDark => t("Zim Dark"),
        }
    }

    /// Returns the theme's fixed polarity, or `None` for [`ColorTheme::Automatic`].
    #[must_use]
    pub const fn polarity(self) -> Option<ThemePolarity> {
        match named_spec(self) {
            Some(spec) => Some(spec.polarity),
            None => None,
        }
    }
}

/// Static semantic colors for one named color theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct ThemeSpec {
    /// Light or dark application polarity for this theme.
    pub(super) polarity: ThemePolarity,
    /// Page background behind Read-view prose.
    pub(super) page_background: Rgb,
    /// Base page ink before page-background contrast enforcement.
    pub(super) page_ink: Rgb,
    /// Subtle background surface behind inline code.
    pub(super) code_surface: Rgb,
    /// Background surface behind code blocks.
    pub(super) code_block_surface: Rgb,
    /// Base plain-code ink before code-surface contrast enforcement.
    pub(super) code_block_ink: Rgb,
    /// Heading color anchor before page-background contrast enforcement.
    pub(super) heading: Rgb,
    /// Link color anchor before page-background contrast enforcement.
    pub(super) link: Rgb,
    /// Completed-task marker anchor before page-background contrast enforcement.
    pub(super) task_checked: Rgb,
    /// Pending-task marker anchor before page-background contrast enforcement.
    pub(super) task_unchecked: Rgb,
    /// Syntax token color anchors before code-surface contrast enforcement.
    pub(super) syntax: SyntaxPalette,
}

const MONOKAI_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x27, 0x28, 0x22),
    page_ink: Rgb::new(0xf8, 0xf8, 0xf2),
    code_surface: Rgb::new(0x38, 0x39, 0x33),
    code_block_surface: Rgb::new(0x1e, 0x1f, 0x1a),
    code_block_ink: Rgb::new(0xf8, 0xf8, 0xf2),
    heading: Rgb::new(0x66, 0xd9, 0xef),
    link: Rgb::new(0x66, 0xd9, 0xef),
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
};

const DRACULA_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x28, 0x2a, 0x36),
    page_ink: Rgb::new(0xf8, 0xf8, 0xf2),
    code_surface: Rgb::new(0x39, 0x3a, 0x45),
    code_block_surface: Rgb::new(0x21, 0x22, 0x2c),
    code_block_ink: Rgb::new(0xf8, 0xf8, 0xf2),
    heading: Rgb::new(0x8b, 0xe9, 0xfd),
    link: Rgb::new(0x8b, 0xe9, 0xfd),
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
};

const GITHUB_LIGHT_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xff, 0xff, 0xff),
    page_ink: Rgb::new(0x1f, 0x23, 0x28),
    code_surface: Rgb::new(0xea, 0xee, 0xf2),
    code_block_surface: Rgb::new(0xf6, 0xf8, 0xfa),
    code_block_ink: Rgb::new(0x1f, 0x23, 0x28),
    heading: Rgb::new(0x09, 0x69, 0xda),
    link: Rgb::new(0x09, 0x69, 0xda),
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
};

const GITHUB_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x0d, 0x11, 0x17),
    page_ink: Rgb::new(0xe6, 0xed, 0xf3),
    code_surface: Rgb::new(0x1f, 0x26, 0x30),
    code_block_surface: Rgb::new(0x16, 0x1b, 0x22),
    code_block_ink: Rgb::new(0xe6, 0xed, 0xf3),
    heading: Rgb::new(0x58, 0xa6, 0xff),
    link: Rgb::new(0x58, 0xa6, 0xff),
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
};

const IDLE_NEW_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xff, 0xff, 0xff),
    page_ink: Rgb::new(0x00, 0x00, 0x00),
    code_surface: Rgb::new(0xec, 0xec, 0xec),
    code_block_surface: Rgb::new(0xf7, 0xf7, 0xf7),
    code_block_ink: Rgb::new(0x00, 0x00, 0x00),
    heading: Rgb::new(0x00, 0x00, 0xff),
    link: Rgb::new(0x00, 0x00, 0xff),
    task_checked: Rgb::new(0x00, 0xaa, 0x00),
    task_unchecked: Rgb::new(0xdd, 0x00, 0x00),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xff, 0x77, 0x00),
        type_name: Rgb::new(0x90, 0x00, 0x90),
        function: Rgb::new(0x00, 0x00, 0xff),
        string: Rgb::new(0x00, 0xaa, 0x00),
        // IDLE New leaves numbers in normal ink; its console dark red keeps them distinct.
        number: Rgb::new(0x77, 0x00, 0x00),
        comment: Rgb::new(0xdd, 0x00, 0x00),
    },
};

const IDLE_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x00, 0x22, 0x40),
    page_ink: Rgb::new(0xff, 0xff, 0xff),
    code_surface: Rgb::new(0x16, 0x3e, 0x4a),
    code_block_surface: Rgb::new(0x00, 0x1a, 0x33),
    code_block_ink: Rgb::new(0xff, 0xff, 0xff),
    heading: Rgb::new(0x5e, 0x5e, 0xff),
    link: Rgb::new(0x5e, 0x5e, 0xff),
    task_checked: Rgb::new(0x02, 0xff, 0x02),
    task_unchecked: Rgb::new(0xff, 0x4d, 0x4d),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xff, 0x80, 0x00),
        type_name: Rgb::new(0xff, 0x00, 0xff),
        function: Rgb::new(0x5e, 0x5e, 0xff),
        string: Rgb::new(0x02, 0xff, 0x02),
        number: Rgb::new(0xff, 0xb3, 0xb3),
        comment: Rgb::new(0xdd, 0x00, 0x00),
    },
};

const SOLARIZED_LIGHT_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xfd, 0xf6, 0xe3),
    page_ink: Rgb::new(0x58, 0x6e, 0x75),
    code_surface: Rgb::new(0xff, 0xfb, 0xea),
    code_block_surface: Rgb::new(0xee, 0xe8, 0xd5),
    code_block_ink: Rgb::new(0x58, 0x6e, 0x75),
    heading: Rgb::new(0x26, 0x8b, 0xd2),
    link: Rgb::new(0x26, 0x8b, 0xd2),
    task_checked: Rgb::new(0x85, 0x99, 0x00),
    task_unchecked: Rgb::new(0xdc, 0x32, 0x2f),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0x85, 0x99, 0x00),
        type_name: Rgb::new(0x6c, 0x71, 0xc4),
        function: Rgb::new(0x26, 0x8b, 0xd2),
        string: Rgb::new(0x2a, 0xa1, 0x98),
        number: Rgb::new(0xd3, 0x36, 0x82),
        comment: Rgb::new(0x93, 0xa1, 0xa1),
    },
};

const SOLARIZED_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x00, 0x2b, 0x36),
    page_ink: Rgb::new(0x93, 0xa1, 0xa1),
    code_surface: Rgb::new(0x00, 0x1d, 0x26),
    code_block_surface: Rgb::new(0x07, 0x36, 0x42),
    code_block_ink: Rgb::new(0x93, 0xa1, 0xa1),
    heading: Rgb::new(0x26, 0x8b, 0xd2),
    link: Rgb::new(0x26, 0x8b, 0xd2),
    task_checked: Rgb::new(0x85, 0x99, 0x00),
    task_unchecked: Rgb::new(0xdc, 0x32, 0x2f),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0x85, 0x99, 0x00),
        type_name: Rgb::new(0x6c, 0x71, 0xc4),
        function: Rgb::new(0x26, 0x8b, 0xd2),
        string: Rgb::new(0x2a, 0xa1, 0x98),
        number: Rgb::new(0xd3, 0x36, 0x82),
        comment: Rgb::new(0x58, 0x6e, 0x75),
    },
};

const GRUVBOX_LIGHT_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xfb, 0xf1, 0xc7),
    page_ink: Rgb::new(0x3c, 0x38, 0x36),
    code_surface: Rgb::new(0xfd, 0xf5, 0xcf),
    code_block_surface: Rgb::new(0xf2, 0xe5, 0xbc),
    code_block_ink: Rgb::new(0x3c, 0x38, 0x36),
    heading: Rgb::new(0x07, 0x66, 0x78),
    link: Rgb::new(0x07, 0x66, 0x78),
    task_checked: Rgb::new(0x79, 0x74, 0x0e),
    task_unchecked: Rgb::new(0x9d, 0x00, 0x06),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0x9d, 0x00, 0x06),
        type_name: Rgb::new(0xb5, 0x76, 0x14),
        function: Rgb::new(0x07, 0x66, 0x78),
        string: Rgb::new(0x79, 0x74, 0x0e),
        number: Rgb::new(0x8f, 0x3f, 0x71),
        comment: Rgb::new(0x92, 0x83, 0x74),
    },
};

const GRUVBOX_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x28, 0x28, 0x28),
    page_ink: Rgb::new(0xeb, 0xdb, 0xb2),
    code_surface: Rgb::new(0x38, 0x36, 0x33),
    code_block_surface: Rgb::new(0x1d, 0x20, 0x21),
    code_block_ink: Rgb::new(0xeb, 0xdb, 0xb2),
    heading: Rgb::new(0x83, 0xa5, 0x98),
    link: Rgb::new(0x83, 0xa5, 0x98),
    task_checked: Rgb::new(0xb8, 0xbb, 0x26),
    task_unchecked: Rgb::new(0xfb, 0x49, 0x34),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xfb, 0x49, 0x34),
        type_name: Rgb::new(0xfa, 0xbd, 0x2f),
        function: Rgb::new(0x83, 0xa5, 0x98),
        string: Rgb::new(0xb8, 0xbb, 0x26),
        number: Rgb::new(0xd3, 0x86, 0x9b),
        comment: Rgb::new(0x92, 0x83, 0x74),
    },
};

const ONE_LIGHT_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xfa, 0xfa, 0xfa),
    page_ink: Rgb::new(0x38, 0x3a, 0x42),
    code_surface: Rgb::new(0xe7, 0xe7, 0xe7),
    code_block_surface: Rgb::new(0xf0, 0xf0, 0xf0),
    code_block_ink: Rgb::new(0x38, 0x3a, 0x42),
    heading: Rgb::new(0x40, 0x78, 0xf2),
    link: Rgb::new(0x40, 0x78, 0xf2),
    task_checked: Rgb::new(0x50, 0xa1, 0x4f),
    task_unchecked: Rgb::new(0xe4, 0x56, 0x49),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xa6, 0x26, 0xa4),
        type_name: Rgb::new(0x01, 0x84, 0xbc),
        function: Rgb::new(0x40, 0x78, 0xf2),
        string: Rgb::new(0x50, 0xa1, 0x4f),
        number: Rgb::new(0x98, 0x68, 0x01),
        comment: Rgb::new(0xa0, 0xa1, 0xa7),
    },
};

const ONE_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x28, 0x2c, 0x34),
    page_ink: Rgb::new(0xab, 0xb2, 0xbf),
    code_surface: Rgb::new(0x32, 0x37, 0x3f),
    code_block_surface: Rgb::new(0x21, 0x25, 0x2b),
    code_block_ink: Rgb::new(0xab, 0xb2, 0xbf),
    heading: Rgb::new(0x61, 0xaf, 0xef),
    link: Rgb::new(0x61, 0xaf, 0xef),
    task_checked: Rgb::new(0x98, 0xc3, 0x79),
    task_unchecked: Rgb::new(0xe0, 0x6c, 0x75),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xc6, 0x78, 0xdd),
        type_name: Rgb::new(0xe5, 0xc0, 0x7b),
        function: Rgb::new(0x61, 0xaf, 0xef),
        string: Rgb::new(0x98, 0xc3, 0x79),
        number: Rgb::new(0xd1, 0x9a, 0x66),
        comment: Rgb::new(0x5c, 0x63, 0x70),
    },
};

const ZIM_LIGHT_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Light,
    page_background: Rgb::new(0xff, 0xff, 0xff),
    page_ink: Rgb::new(0x2e, 0x34, 0x36),
    code_surface: Rgb::new(0xf1, 0xf1, 0xef),
    code_block_surface: Rgb::new(0xe5, 0xe5, 0xe2),
    code_block_ink: Rgb::new(0x2e, 0x34, 0x36),
    heading: Rgb::new(0x4e, 0x9a, 0x06),
    link: Rgb::new(0x34, 0x65, 0xa4),
    task_checked: Rgb::new(0x4e, 0x9a, 0x06),
    task_unchecked: Rgb::new(0xcc, 0x00, 0x00),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xa4, 0x00, 0x00),
        type_name: Rgb::new(0x75, 0x50, 0x7b),
        function: Rgb::new(0xce, 0x5c, 0x00),
        string: Rgb::new(0x4e, 0x9a, 0x06),
        number: Rgb::new(0x34, 0x65, 0xa4),
        comment: Rgb::new(0x55, 0x57, 0x53),
    },
};

const ZIM_DARK_SPEC: ThemeSpec = ThemeSpec {
    polarity: ThemePolarity::Dark,
    page_background: Rgb::new(0x2e, 0x34, 0x36),
    page_ink: Rgb::new(0xee, 0xee, 0xec),
    code_surface: Rgb::new(0x3d, 0x42, 0x44),
    code_block_surface: Rgb::new(0x23, 0x28, 0x2a),
    code_block_ink: Rgb::new(0xd3, 0xd7, 0xcf),
    heading: Rgb::new(0x73, 0xd2, 0x16),
    link: Rgb::new(0x72, 0x9f, 0xcf),
    task_checked: Rgb::new(0x73, 0xd2, 0x16),
    task_unchecked: Rgb::new(0xef, 0x29, 0x29),
    syntax: SyntaxPalette {
        keyword: Rgb::new(0xef, 0x29, 0x29),
        type_name: Rgb::new(0xad, 0x7f, 0xa8),
        function: Rgb::new(0xfc, 0xaf, 0x3e),
        string: Rgb::new(0x8a, 0xe2, 0x34),
        number: Rgb::new(0x72, 0x9f, 0xcf),
        comment: Rgb::new(0xba, 0xbd, 0xb6),
    },
};

/// Returns the static color specification for a non-default color theme.
pub(super) const fn named_spec(theme: ColorTheme) -> Option<ThemeSpec> {
    match theme {
        ColorTheme::Automatic => None,
        ColorTheme::Monokai => Some(MONOKAI_SPEC),
        ColorTheme::Dracula => Some(DRACULA_SPEC),
        ColorTheme::GitHubLight => Some(GITHUB_LIGHT_SPEC),
        ColorTheme::GitHubDark => Some(GITHUB_DARK_SPEC),
        ColorTheme::IdleNew => Some(IDLE_NEW_SPEC),
        ColorTheme::IdleDark => Some(IDLE_DARK_SPEC),
        ColorTheme::SolarizedLight => Some(SOLARIZED_LIGHT_SPEC),
        ColorTheme::SolarizedDark => Some(SOLARIZED_DARK_SPEC),
        ColorTheme::GruvboxLight => Some(GRUVBOX_LIGHT_SPEC),
        ColorTheme::GruvboxDark => Some(GRUVBOX_DARK_SPEC),
        ColorTheme::OneLight => Some(ONE_LIGHT_SPEC),
        ColorTheme::OneDark => Some(ONE_DARK_SPEC),
        ColorTheme::ZimLight => Some(ZIM_LIGHT_SPEC),
        ColorTheme::ZimDark => Some(ZIM_DARK_SPEC),
    }
}
