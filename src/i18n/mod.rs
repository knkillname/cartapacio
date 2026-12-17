//! UI-independent localization helpers backed by GNU gettext.
//!
//! The application stores English source strings and loads compiled message
//! catalogs at runtime. Core modules may call these helpers without depending
//! on GTK. `init` binds the catalog domain and resolves the locale directory;
//! the GTK startup path configures the process locale before UI construction.
//!
//! Locale directories are resolved in this order:
//! 1. the `CARTAPACIO_LOCALEDIR` environment variable when non-empty,
//! 2. `<executable>/../share/locale` for an installed prefix,
//! 3. `<executable>/share/locale` for an extracted release archive,
//! 4. the development `target/locale` directory in debug builds.
//!
//! # Examples
//!
//! ```
//! use cartapacio::i18n::{self, t, tf};
//!
//! assert_eq!(t("Preferences"), "Preferences");
//! let message = tf("Open %1$s", &[&"home.md"]);
//! assert_eq!(message, "Open home.md");
//! i18n::init();
//! ```

use std::fmt;
use std::path::{Path, PathBuf};

use chrono::{DateTime, FixedOffset};

mod format;

#[cfg(test)]
mod tests;

/// Gettext text domain identifier for Cartapacio message catalogs.
pub const DOMAIN: &str = "cartapacio";

/// Environment variable overriding the compiled catalog search directory.
pub const LOCALE_DIR_ENV: &str = "CARTAPACIO_LOCALEDIR";

/// Binds the gettext domain and resolves the locale catalog directory.
///
/// Missing directories or gettext errors are non-fatal so the application
/// continues with untranslated English source strings.
pub fn init() {
    let explicit = std::env::var_os(LOCALE_DIR_ENV)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);
    let executable_dir = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf));
    let development = development_locale_dir();
    let Some(directory) = resolve_locale_dir(
        explicit.as_deref(),
        executable_dir.as_deref(),
        development.as_deref(),
    ) else {
        return;
    };
    let _ = gettextrs::bindtextdomain(DOMAIN, &directory);
    let _ = gettextrs::bind_textdomain_codeset(DOMAIN, "UTF-8");
    let _ = gettextrs::textdomain(DOMAIN);
}

/// Returns the local development catalog directory when running debug builds.
fn development_locale_dir() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        Some(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("target")
                .join("locale"),
        )
    } else {
        None
    }
}

/// Resolves the catalog directory from explicit, installed, and development candidates.
fn resolve_locale_dir(
    explicit: Option<&Path>,
    executable_dir: Option<&Path>,
    development: Option<&Path>,
) -> Option<PathBuf> {
    if let Some(explicit) = explicit {
        return Some(explicit.to_path_buf());
    }
    let installed = executable_dir.map(|directory| directory.join("../share/locale"));
    let extracted = executable_dir.map(|directory| directory.join("share/locale"));
    [installed.as_deref(), extracted.as_deref(), development]
        .into_iter()
        .flatten()
        .find(|candidate| candidate.is_dir())
        .map(Path::to_path_buf)
}

/// Translates one message for the active locale.
///
/// Returns the English source string when no catalog or translation exists.
#[must_use]
pub fn t(message: &'static str) -> String {
    gettextrs::gettext(message)
}

/// Translates a plural message for the active locale.
///
/// Returns the singular or plural English form according to gettext plural
/// rules when no catalog is loaded.
#[must_use]
pub fn tn(singular: &'static str, plural: &'static str, count: u64) -> String {
    gettextrs::ngettext(singular, plural, plural_count(count))
}

/// Translates a template and substitutes positional placeholder arguments.
#[must_use]
pub fn tf(template: &'static str, args: &[&dyn fmt::Display]) -> String {
    let translated = gettextrs::gettext(template);
    format::substitute(&translated, args)
}

/// Translates a plural template and substitutes positional placeholder arguments.
#[must_use]
pub fn tnf(
    singular: &'static str,
    plural: &'static str,
    count: u64,
    args: &[&dyn fmt::Display],
) -> String {
    let translated = gettextrs::ngettext(singular, plural, plural_count(count));
    format::substitute(&translated, args)
}

/// Formats a timestamp for display using the active locale.
///
/// The stored RFC 3339 timestamp is converted to local time and formatted with
/// the platform's locale-aware date and time representation. If conversion
/// fails, the original timestamp text is preserved.
#[must_use]
pub fn format_timestamp(timestamp: DateTime<FixedOffset>) -> String {
    glib::DateTime::from_unix_local(timestamp.timestamp())
        .and_then(|local| local.format("%x %H:%M"))
        .map_or_else(|_| timestamp.to_rfc3339(), |value| value.to_string())
}

/// Saturates a count to the `gettext` plural argument range.
fn plural_count(count: u64) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}
