//! Opaque sRGB colors, WCAG contrast math, and contrast fallback helpers.

/// Minimum contrast ratio for body-size text.
pub const BODY_TEXT_MIN_CONTRAST: f64 = 4.5;
/// Minimum contrast ratio for large text and structural rules.
pub const LARGE_TEXT_MIN_CONTRAST: f64 = 3.0;

/// A semantic color stored as opaque 8-bit sRGB channels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Rgb {
    /// Red channel from `0` to `255`.
    pub red: u8,
    /// Green channel from `0` to `255`.
    pub green: u8,
    /// Blue channel from `0` to `255`.
    pub blue: u8,
}

impl Rgb {
    /// Opaque black.
    pub const BLACK: Self = Self::new(0, 0, 0);
    /// Opaque white.
    pub const WHITE: Self = Self::new(255, 255, 255);

    /// Creates a color from explicit sRGB channels.
    #[must_use]
    pub const fn new(red: u8, green: u8, blue: u8) -> Self {
        Self { red, green, blue }
    }

    /// Parses an opaque `#rrggbb` color, returning `None` for invalid input.
    #[must_use]
    pub fn from_hex(hex: &str) -> Option<Self> {
        let hex = hex.trim().strip_prefix('#').unwrap_or_else(|| hex.trim());
        if hex.len() != 6 {
            return None;
        }
        let red = u8::from_str_radix(&hex[0..2], 16).ok()?;
        let green = u8::from_str_radix(&hex[2..4], 16).ok()?;
        let blue = u8::from_str_radix(&hex[4..6], 16).ok()?;
        Some(Self::new(red, green, blue))
    }

    /// Formats the color as lowercase `#rrggbb`.
    #[must_use]
    pub fn to_hex(self) -> String {
        format!("#{:02x}{:02x}{:02x}", self.red, self.green, self.blue)
    }

    /// Returns the WCAG relative luminance of the color.
    #[must_use]
    pub fn relative_luminance(self) -> f64 {
        0.2126f64.mul_add(
            linear_channel(self.red),
            0.7152f64.mul_add(
                linear_channel(self.green),
                0.0722 * linear_channel(self.blue),
            ),
        )
    }

    /// Returns the WCAG contrast ratio between two colors.
    #[must_use]
    pub fn contrast_ratio(self, other: Self) -> f64 {
        let first = self.relative_luminance();
        let second = other.relative_luminance();
        let (lighter, darker) = if first >= second {
            (first, second)
        } else {
            (second, first)
        };
        (lighter + 0.05) / (darker + 0.05)
    }

    /// Mixes this color toward `target`; `amount` `0.0` keeps `self` and `1.0`
    /// returns `target`.
    #[must_use]
    pub fn blend_toward(self, target: Self, amount: f64) -> Self {
        let amount = if amount.is_finite() {
            amount.clamp(0.0, 1.0)
        } else {
            0.0
        };
        let channel = |start: u8, end: u8| -> u8 {
            rounded_channel(f64::from(end).mul_add(amount, f64::from(start) * (1.0 - amount)))
        };
        Self::new(
            channel(self.red, target.red),
            channel(self.green, target.green),
            channel(self.blue, target.blue),
        )
    }

    /// Returns a color close to `self` that meets `min_ratio` against `background`.
    ///
    /// When `self` already meets the threshold it is returned unchanged. Otherwise
    /// the color is blended toward black or white (whichever contrasts more with
    /// the background) until the threshold is reached.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::theme::Rgb;
    ///
    /// let pale = Rgb::new(0xcc, 0xcc, 0xcc);
    /// let background = Rgb::WHITE;
    /// assert!(pale.contrast_ratio(background) < 3.0);
    /// let readable = pale.ensure_contrast(background, 3.0);
    /// assert!(readable.contrast_ratio(background) >= 3.0);
    /// ```
    #[must_use]
    pub fn ensure_contrast(self, background: Self, min_ratio: f64) -> Self {
        if !min_ratio.is_finite() || self.contrast_ratio(background) >= min_ratio {
            return self;
        }
        let target = if background.relative_luminance() >= 0.5 {
            Self::BLACK
        } else {
            Self::WHITE
        };
        if target.contrast_ratio(background) < min_ratio {
            return target;
        }
        let mut low = 0.0;
        let mut high = 1.0;
        let mut best = target;
        for _ in 0..24 {
            let midpoint = f64::midpoint(low, high);
            let candidate = self.blend_toward(target, midpoint);
            if candidate.contrast_ratio(background) >= min_ratio {
                best = candidate;
                high = midpoint;
            } else {
                low = midpoint;
            }
        }
        best
    }
}

/// Converts one sRGB channel to linear light for luminance computation.
fn linear_channel(channel: u8) -> f64 {
    let value = f64::from(channel) / 255.0;
    if value <= 0.040_45 {
        value / 12.92
    } else {
        ((value + 0.055) / 1.055).powf(2.4)
    }
}

/// Rounds a possibly out-of-range channel value into an 8-bit channel.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
const fn rounded_channel(value: f64) -> u8 {
    value.round().clamp(0.0, 255.0) as u8
}
