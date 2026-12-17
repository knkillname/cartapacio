//! App-wide preference persistence outside notebooks.
//!
//! Preferences include capability and shell plugin toggles and the app-wide
//! color theme (Automatic or a named light/dark theme). They live under
//! `$XDG_CONFIG_HOME/cartapacio/preferences.conf`, falling back to
//! `$HOME/.config/cartapacio/preferences.conf`. The file uses a small versioned
//! `key=value` format: version 2 stores `color-theme`, while legacy version-1
//! files with `appearance` and `reading-theme` keys migrate deterministically.
//! Named legacy themes win over legacy appearance, missing or
//! `colorblind-safe` themes migrate to `Automatic`, and `idle-classic` maps to
//! `IDLE New`. Unknown capability and plugin identifiers are ignored, missing
//! or malformed files resolve to defaults, and writes use an atomic temporary
//! file.

use std::env;
use std::ffi::OsStr;
use std::fmt::Write as _;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::capabilities::RequestedPreferences;
use crate::theme::ColorTheme;

/// Current preferences file format version.
pub const PREFERENCES_VERSION: &str = "2";

/// App-wide preferences outside notebooks.
///
/// This combines feature/plugin requested states with the app-wide color
/// theme. It is persisted in `preferences.conf` separately from notebook
/// folders and state files.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct AppPreferences {
    requested: RequestedPreferences,
    color_theme: ColorTheme,
}

impl AppPreferences {
    /// Creates preferences with the Automatic color theme and explicit feature states.
    #[must_use]
    pub const fn with_requested(requested: RequestedPreferences) -> Self {
        Self {
            requested,
            color_theme: ColorTheme::Automatic,
        }
    }

    /// Returns the selected app-wide color theme.
    #[must_use]
    pub const fn color_theme(&self) -> ColorTheme {
        self.color_theme
    }

    /// Updates the selected app-wide color theme.
    pub const fn set_color_theme(&mut self, theme: ColorTheme) {
        self.color_theme = theme;
    }

    /// Returns requested capability and plugin states.
    #[must_use]
    pub const fn requested(&self) -> &RequestedPreferences {
        &self.requested
    }

    /// Returns mutable requested capability and plugin states.
    pub const fn requested_mut(&mut self) -> &mut RequestedPreferences {
        &mut self.requested
    }
}

/// Environment-resolved location for persisted app preferences.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PreferencesStore {
    path: Option<PathBuf>,
}

impl PreferencesStore {
    /// Creates a store for the current process environment.
    #[must_use]
    pub fn from_env() -> Self {
        Self::with_path(Self::path_environment())
    }

    /// Creates a store for an explicit optional path.
    #[must_use]
    pub const fn with_path(path: Option<PathBuf>) -> Self {
        Self { path }
    }

    /// Returns the configured preferences path, if any.
    #[must_use]
    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    /// Returns the preferences path derived from the current environment.
    #[must_use]
    pub fn path_environment() -> Option<PathBuf> {
        let xdg_config_home = env::var_os("XDG_CONFIG_HOME");
        let home = env::var_os("HOME");
        Self::path_from(xdg_config_home.as_deref(), home.as_deref())
    }

    /// Returns the preferences path for explicit XDG and home environment values.
    ///
    /// Non-empty `xdg_config_home` takes precedence; otherwise non-empty
    /// `home` is used with the `.config` suffix. Empty values are treated as
    /// unset.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::ffi::OsStr;
    /// use std::path::PathBuf;
    ///
    /// use cartapacio::storage::preferences::PreferencesStore;
    ///
    /// assert_eq!(
    ///     PreferencesStore::path_from(Some(OsStr::new("/config")), None),
    ///     Some(PathBuf::from("/config/cartapacio/preferences.conf")),
    /// );
    /// assert_eq!(
    ///     PreferencesStore::path_from(None, Some(OsStr::new("/home/user"))),
    ///     Some(PathBuf::from(
    ///         "/home/user/.config/cartapacio/preferences.conf"
    ///     )),
    /// );
    /// ```
    #[must_use]
    pub fn path_from(xdg_config_home: Option<&OsStr>, home: Option<&OsStr>) -> Option<PathBuf> {
        let base = xdg_config_home
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
            .or_else(|| {
                home.filter(|value| !value.is_empty())
                    .map(|value| PathBuf::from(value).join(".config"))
            })?;
        Some(base.join("cartapacio").join("preferences.conf"))
    }

    /// Loads requested preferences from the store path, or in-memory defaults when absent.
    #[must_use]
    pub fn load(&self) -> RequestedPreferences {
        self.path
            .as_deref()
            .map_or_else(RequestedPreferences::default, load_preferences)
    }

    /// Loads all app preferences, or in-memory defaults when absent.
    #[must_use]
    pub fn load_app(&self) -> AppPreferences {
        self.path
            .as_deref()
            .map_or_else(AppPreferences::default, load_app_preferences)
    }

    /// Saves requested preferences to the store path, doing nothing without a path.
    ///
    /// # Errors
    ///
    /// Returns an error when the preferences file cannot be written.
    pub fn save(&self, preferences: &RequestedPreferences) -> io::Result<()> {
        self.path
            .as_deref()
            .map_or(Ok(()), |path| save_preferences(path, preferences))
    }

    /// Saves all app preferences to the store path, doing nothing without a path.
    ///
    /// # Errors
    ///
    /// Returns an error when the preferences file cannot be written.
    pub fn save_app(&self, preferences: &AppPreferences) -> io::Result<()> {
        self.path
            .as_deref()
            .map_or(Ok(()), |path| save_app_preferences(path, preferences))
    }
}

/// Loads requested capability and plugin preferences from `path`.
///
/// Missing, unreadable, malformed, or unsupported-version files resolve to
/// defaults. Unknown capability and plugin identifiers are ignored.
///
/// # Examples
///
/// ```
/// use cartapacio::capabilities::RequestedPreferences;
/// use cartapacio::storage::preferences::{load_preferences, save_preferences};
///
/// let path = std::env::temp_dir().join(format!(
///     "cartapacio-preferences-example-{}.conf",
///     std::process::id()
/// ));
/// let mut preferences = RequestedPreferences::default();
/// assert!(preferences.set_requested("toc", false));
/// save_preferences(&path, &preferences).unwrap();
/// assert_eq!(load_preferences(&path), preferences);
/// let _ = std::fs::remove_file(path);
/// ```
#[must_use]
pub fn load_preferences(path: &Path) -> RequestedPreferences {
    load_app_preferences(path).requested
}

/// Loads all app preferences from `path`, falling back to defaults when absent or malformed.
///
/// # Examples
///
/// ```
/// use cartapacio::storage::preferences::{
///     AppPreferences, load_app_preferences, save_app_preferences,
/// };
/// use cartapacio::theme::ColorTheme;
///
/// let path = std::env::temp_dir().join(format!(
///     "cartapacio-app-preferences-example-{}.conf",
///     std::process::id()
/// ));
/// let mut preferences = AppPreferences::default();
/// preferences.set_color_theme(ColorTheme::SolarizedDark);
/// save_app_preferences(&path, &preferences).unwrap();
/// assert_eq!(load_app_preferences(&path).color_theme(), ColorTheme::SolarizedDark);
/// let _ = std::fs::remove_file(path);
/// ```
#[must_use]
pub fn load_app_preferences(path: &Path) -> AppPreferences {
    let Ok(contents) = fs::read_to_string(path) else {
        return AppPreferences::default();
    };
    parse_app_preferences(&contents).unwrap_or_default()
}

/// Saves requested capability and plugin preferences to `path`.
///
/// # Errors
///
/// Returns an error when the preferences file cannot be written.
pub fn save_preferences(path: &Path, preferences: &RequestedPreferences) -> io::Result<()> {
    let app = AppPreferences::with_requested(preferences.clone());
    save_app_preferences(path, &app)
}

/// Saves all app preferences to `path`, creating parent directories atomically.
///
/// The content is written to a sibling temporary file and renamed into place so
/// a failed write cannot leave a half-written preferences file. Saves always
/// write the version-2 format regardless of the loaded file version.
///
/// # Errors
///
/// Returns an error when the preferences file cannot be written.
pub fn save_app_preferences(path: &Path, preferences: &AppPreferences) -> io::Result<()> {
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        fs::create_dir_all(parent)?;
    }
    let file_name = path
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "missing file name"))?;
    let mut temporary_name = file_name.to_os_string();
    temporary_name.push(".tmp");
    let temporary = path.with_file_name(temporary_name);

    let result = fs::write(&temporary, serialize_app_preferences(preferences))
        .and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

/// Serializes app preferences with known keys and sorted feature states.
fn serialize_app_preferences(preferences: &AppPreferences) -> String {
    let mut output = format!(
        "version={PREFERENCES_VERSION}\ncolor-theme={}\n",
        preferences.color_theme.id()
    );
    for (id, requested) in preferences.requested.iter() {
        let enabled = if requested { "true" } else { "false" };
        let _ = writeln!(output, "{id}={enabled}");
    }
    output
}

/// Parses a boolean feature preference value.
fn parse_bool(value: &str) -> Option<bool> {
    match value {
        "true" => Some(true),
        "false" => Some(false),
        _ => None,
    }
}

/// Reports whether a version-1 appearance value is valid.
fn is_legacy_appearance(value: &str) -> bool {
    matches!(value, "system" | "light" | "dark")
}

/// Parses versioned app preferences, returning `None` for malformed input.
fn parse_app_preferences(contents: &str) -> Option<AppPreferences> {
    let mut version: Option<&str> = None;
    let mut entries = Vec::new();
    for line in contents.lines().filter(|line| !line.trim().is_empty()) {
        let (key, value) = line.split_once('=')?;
        let key = key.trim();
        let value = value.trim();
        if key.is_empty() || key.chars().any(char::is_whitespace) {
            return None;
        }
        if key == "version" {
            version = Some(value);
        } else {
            entries.push((key, value));
        }
    }
    let version = version?;
    let mut preferences = AppPreferences::default();
    match version {
        PREFERENCES_VERSION => {
            for (key, value) in entries {
                if key == "color-theme" {
                    preferences.set_color_theme(ColorTheme::from_id(value)?);
                } else {
                    let enabled = parse_bool(value)?;
                    preferences.requested_mut().set_requested(key, enabled);
                }
            }
        }
        "1" => {
            let mut legacy_theme = None;
            for (key, value) in entries {
                match key {
                    "appearance" => {
                        if !is_legacy_appearance(value) {
                            return None;
                        }
                    }
                    "reading-theme" => {
                        legacy_theme = Some(ColorTheme::from_id(value)?);
                    }
                    _ => {
                        let enabled = parse_bool(value)?;
                        preferences.requested_mut().set_requested(key, enabled);
                    }
                }
            }
            preferences.set_color_theme(legacy_theme.unwrap_or_default());
        }
        _ => return None,
    }
    Some(preferences)
}

/// Parses requested capability and plugin preferences, returning `None` for malformed input.
#[cfg(test)]
fn parse_preferences(contents: &str) -> Option<RequestedPreferences> {
    parse_app_preferences(contents).map(|preferences| preferences.requested)
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;
    use std::path::PathBuf;

    use super::{PreferencesStore, load_preferences, parse_preferences, save_preferences};
    use crate::capabilities::{FeatureSet, RequestedPreferences, registry_descriptors};
    use crate::plugins::{ShellPluginSet, TASKS_EXPLORER_ID};
    use crate::test_support::TempDir;

    #[test]
    fn path_prefers_xdg_config_home_and_falls_back_to_home() {
        assert_eq!(
            PreferencesStore::path_from(
                Some(OsStr::new("/config-home")),
                Some(OsStr::new("/home/user"))
            ),
            Some(PathBuf::from("/config-home/cartapacio/preferences.conf"))
        );
        assert_eq!(
            PreferencesStore::path_from(None, Some(OsStr::new("/home/user"))),
            Some(PathBuf::from(
                "/home/user/.config/cartapacio/preferences.conf"
            ))
        );
        assert_eq!(
            PreferencesStore::path_from(Some(OsStr::new("")), None),
            None
        );
    }

    #[test]
    fn missing_and_malformed_files_fall_back_to_defaults() {
        let temp = TempDir::new("preferences-bad");
        let missing = temp.path().join("missing.conf");
        assert_eq!(load_preferences(&missing), RequestedPreferences::default());

        for contents in [
            "toc=true\n",
            "version=3\ntoc=true\n",
            "version=1\ntoc=maybe\n",
            "version=1\nnot-a-line\n",
            "version=1\nbad key=true\n",
            "version=1\nappearance=neon\n",
            "version=1\nreading-theme=unknown\n",
            "version=1\nappearance=light\nnot-a-line\n",
            "version=2\ncolor-theme=unknown\n",
            "version=2\ntoc=maybe\n",
        ] {
            assert_eq!(
                parse_preferences(contents),
                None,
                "expected malformed: {contents:?}"
            );
            let path = temp.path().join("bad.conf");
            std::fs::write(&path, contents).unwrap();
            assert_eq!(load_preferences(&path), RequestedPreferences::default());
        }
    }

    #[test]
    fn defaults_and_malformed_fallbacks_enable_every_capability_and_plugin() {
        let temp = TempDir::new("preferences-defaults");
        let missing = temp.path().join("missing.conf");
        let malformed = temp.path().join("malformed.conf");
        std::fs::write(&malformed, "version=1\ntoc=false\nnot-a-line\n").unwrap();
        for preferences in [
            RequestedPreferences::default(),
            load_preferences(&missing),
            load_preferences(&malformed),
        ] {
            for descriptor in registry_descriptors() {
                assert!(preferences.is_requested(&descriptor.id));
            }
            assert!(preferences.is_requested(TASKS_EXPLORER_ID));
            let features = FeatureSet::from_requested(&preferences);
            for descriptor in registry_descriptors() {
                assert!(features.is_active(&descriptor.id));
            }
            assert!(ShellPluginSet::from_requested(&preferences).is_active(TASKS_EXPLORER_ID));
        }
    }

    #[test]
    fn round_trip_preserves_known_preferences_and_ignores_unknown_ids() {
        let temp = TempDir::new("preferences-round-trip");
        let path = temp.path().join("nested").join("preferences.conf");
        let mut preferences = RequestedPreferences::default();
        assert!(preferences.set_requested("toc", false));
        assert!(preferences.set_requested(TASKS_EXPLORER_ID, false));
        save_preferences(&path, &preferences).unwrap();
        assert_eq!(load_preferences(&path), preferences);
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(saved.contains("version=2\n"));
        assert!(saved.contains("color-theme=automatic\n"));
        assert!(saved.contains("toc=false\n"));
        assert!(saved.contains("tasks-explorer=false\n"));

        let with_unknown =
            "version=2\ntoc=false\ntasks-explorer=false\nfuture-capability=true\nunknown=false\n";
        std::fs::write(&path, with_unknown).unwrap();
        let loaded = load_preferences(&path);
        assert!(!loaded.is_requested("toc"));
        assert!(!loaded.is_requested(TASKS_EXPLORER_ID));
        assert!(!loaded.is_requested("future-capability"));
        assert!(!loaded.is_requested("unknown"));
    }

    #[test]
    fn atomic_save_leaves_no_temporary_file_and_reports_failures() {
        let temp = TempDir::new("preferences-atomic");
        let path = temp.path().join("preferences.conf");
        let mut preferences = RequestedPreferences::default();
        assert!(preferences.set_requested("toc", true));
        save_preferences(&path, &preferences).unwrap();
        assert!(path.is_file());
        assert!(!path.with_file_name("preferences.conf.tmp").exists());

        let directory = temp.path().join("as-directory");
        std::fs::create_dir(&directory).unwrap();
        assert!(save_preferences(&directory, &preferences).is_err());
    }

    #[test]
    fn store_uses_explicit_path_and_keeps_memory_defaults_without_path() {
        let temp = TempDir::new("preferences-store");
        let path = temp.path().join("preferences.conf");
        let mut preferences = RequestedPreferences::default();
        assert!(preferences.set_requested("toc", true));
        let store = PreferencesStore::with_path(Some(path.clone()));
        store.save(&preferences).unwrap();
        assert_eq!(store.path(), Some(path.as_path()));
        assert_eq!(store.load(), preferences);

        let memory = PreferencesStore::with_path(None);
        assert_eq!(memory.load(), RequestedPreferences::default());
        assert!(memory.save(&preferences).is_ok());
    }

    #[test]
    fn color_theme_preferences_default_round_trip_and_validate() {
        use super::{
            AppPreferences, load_app_preferences, parse_app_preferences, save_app_preferences,
        };
        use crate::theme::{COLOR_THEMES, ColorTheme};

        let defaults = AppPreferences::default();
        assert_eq!(defaults.color_theme(), ColorTheme::Automatic);

        let temp = TempDir::new("preferences-color-theme");
        let path = temp.path().join("preferences.conf");
        let mut preferences = AppPreferences::default();
        preferences.set_color_theme(ColorTheme::Dracula);
        preferences.requested_mut().set_requested("toc", false);
        save_app_preferences(&path, &preferences).unwrap();
        assert_eq!(load_app_preferences(&path), preferences);
        let stored = std::fs::read_to_string(&path).unwrap();
        assert!(stored.contains("version=2\n"));
        assert!(stored.contains("color-theme=dracula\n"));
        assert!(!stored.contains("appearance="));
        assert!(!stored.contains("reading-theme="));

        for theme in COLOR_THEMES {
            assert_eq!(ColorTheme::from_id(theme.id()), Some(theme));
            assert_ne!(theme.label(), "");
        }
        for malformed in [
            "version=2\ncolor-theme=neon\n",
            "version=2\nnot-a-line\n",
            "version=2\ncolor-theme=dracula\ntoc=maybe\n",
        ] {
            assert!(parse_app_preferences(malformed).is_none());
            std::fs::write(&path, malformed).unwrap();
            assert_eq!(load_app_preferences(&path), AppPreferences::default());
        }

        let mut store_permissions = AppPreferences::default();
        store_permissions.set_color_theme(ColorTheme::OneDark);
        let store = PreferencesStore::with_path(Some(path));
        store.save_app(&store_permissions).unwrap();
        assert_eq!(store.load_app(), store_permissions);
    }

    #[test]
    fn legacy_v1_preferences_migrate_named_themes_and_aliases() {
        use super::{load_app_preferences, save_app_preferences};
        use crate::theme::ColorTheme;

        let temp = TempDir::new("preferences-migration");
        let path = temp.path().join("preferences.conf");

        let named =
            "version=1\nappearance=light\nreading-theme=dracula\ntoc=false\ntasks-explorer=false\n";
        std::fs::write(&path, named).unwrap();
        let loaded = load_app_preferences(&path);
        assert_eq!(loaded.color_theme(), ColorTheme::Dracula);
        assert!(!loaded.requested().is_requested("toc"));
        assert!(!loaded.requested().is_requested(TASKS_EXPLORER_ID));

        let idle_classic = "version=1\nappearance=dark\nreading-theme=idle-classic\ntoc=false\n";
        std::fs::write(&path, idle_classic).unwrap();
        let loaded = load_app_preferences(&path);
        assert_eq!(loaded.color_theme(), ColorTheme::IdleNew);
        assert!(!loaded.requested().is_requested("toc"));
        save_app_preferences(&path, &loaded).unwrap();
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(saved.contains("color-theme=idle-new\n"));
        assert!(!saved.contains("idle-classic"));

        for (legacy, expected) in [
            (
                "version=1\nappearance=dark\nreading-theme=colorblind-safe\ntoc=false\n",
                ColorTheme::Automatic,
            ),
            (
                "version=1\nappearance=dark\ntoc=false\n",
                ColorTheme::Automatic,
            ),
            (
                "version=2\ncolor-theme=colorblind-safe\ntoc=false\n",
                ColorTheme::Automatic,
            ),
            (
                "version=2\ncolor-theme=idle-classic\ntoc=false\n",
                ColorTheme::IdleNew,
            ),
        ] {
            std::fs::write(&path, legacy).unwrap();
            let loaded = load_app_preferences(&path);
            assert_eq!(loaded.color_theme(), expected, "legacy: {legacy:?}");
            assert!(!loaded.requested().is_requested("toc"));
        }

        std::fs::write(&path, "version=2\ncolor-theme=colorblind-safe\n").unwrap();
        let loaded = load_app_preferences(&path);
        save_app_preferences(&path, &loaded).unwrap();
        let saved = std::fs::read_to_string(&path).unwrap();
        assert!(saved.contains("color-theme=automatic\n"));
    }
}
