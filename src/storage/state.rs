//! Persistence of window geometry, last-opened notebook, and contents panel state.
//!
//! State lives under `$XDG_STATE_HOME/cartapacio/state.conf` (falling back to
//! `$HOME/.local/state/cartapacio/state.conf`), never inside a notebook.
//! The simple `key=value` format percent-encodes path bytes and writes through
//! a temporary file so a crash cannot leave a half-written state file.

use std::env;
use std::ffi::{OsStr, OsString};
use std::fs;
use std::io;
use std::os::unix::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};

/// Default window width in pixels when no saved state exists.
pub const DEFAULT_WIDTH: i32 = 1024;
/// Default window height in pixels when no saved state exists.
pub const DEFAULT_HEIGHT: i32 = 680;

/// Persisted application state restored at startup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppState {
    /// Last opened notebook folder, if any.
    pub last_notebook: Option<PathBuf>,
    /// Restored non-maximized window width in pixels.
    pub window_width: i32,
    /// Restored non-maximized window height in pixels.
    pub window_height: i32,
    /// Whether the window was maximized when state was saved.
    pub maximized: bool,
    /// Whether the right-hand Contents side panel was expanded when state was saved.
    pub toc_open: bool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            last_notebook: None,
            window_width: DEFAULT_WIDTH,
            window_height: DEFAULT_HEIGHT,
            maximized: false,
            toc_open: true,
        }
    }
}

impl AppState {
    /// Returns the state file path derived from the current process environment.
    ///
    /// Returns `None` when neither `XDG_STATE_HOME` nor `HOME` provides a
    /// base directory.
    #[must_use]
    pub fn path() -> Option<PathBuf> {
        let xdg_state_home = env::var_os("XDG_STATE_HOME");
        let home = env::var_os("HOME");
        Self::path_from(xdg_state_home.as_deref(), home.as_deref())
    }

    /// Returns the state file path for explicit XDG and home environment values.
    ///
    /// Non-empty `xdg_state_home` takes precedence; otherwise non-empty
    /// `home` is used with the `.local/state` suffix. Empty values are treated
    /// as unset.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::ffi::OsStr;
    /// use std::path::PathBuf;
    ///
    /// use cartapacio::storage::state::AppState;
    ///
    /// assert_eq!(
    ///     AppState::path_from(Some(OsStr::new("/state")), None),
    ///     Some(PathBuf::from("/state/cartapacio/state.conf")),
    /// );
    /// assert_eq!(
    ///     AppState::path_from(None, Some(OsStr::new("/home/user"))),
    ///     Some(PathBuf::from("/home/user/.local/state/cartapacio/state.conf")),
    /// );
    /// ```
    #[must_use]
    pub fn path_from(xdg_state_home: Option<&OsStr>, home: Option<&OsStr>) -> Option<PathBuf> {
        let base = xdg_state_home
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
            .or_else(|| {
                home.filter(|value| !value.is_empty())
                    .map(|value| PathBuf::from(value).join(".local").join("state"))
            })?;
        Some(base.join("cartapacio").join("state.conf"))
    }

    /// Loads state from `path`, returning defaults when the file is missing or invalid.
    #[must_use]
    pub fn load(path: &Path) -> Self {
        let Ok(contents) = fs::read_to_string(path) else {
            return Self::default();
        };
        Self::parse(&contents).unwrap_or_default()
    }

    /// Saves the state to the given path, creating parent directories as needed.
    ///
    /// The state is written to a temporary `.conf.tmp` file beside the target
    /// and renamed into place so failed writes do not corrupt existing state.
    ///
    /// # Errors
    ///
    /// Returns an error when the state file cannot be written.
    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(parent) = path
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
        {
            fs::create_dir_all(parent)?;
        }
        let temporary = path.with_extension("conf.tmp");
        fs::write(&temporary, self.serialize())?;
        if let Err(error) = fs::rename(&temporary, path) {
            let _ = fs::remove_file(&temporary);
            return Err(error);
        }
        Ok(())
    }

    /// Formats the state as versioned `key=value` lines with a percent-encoded path.
    fn serialize(&self) -> String {
        let last_notebook = self
            .last_notebook
            .as_deref()
            .map_or_else(String::new, encode_path);
        format!(
            "version=1\nlast_notebook={last_notebook}\nwidth={}\nheight={}\nmaximized={}\ntoc_open={}\n",
            self.window_width, self.window_height, self.maximized, self.toc_open
        )
    }

    /// Parses versioned state lines, returning `None` for malformed values or unknown versions.
    ///
    /// Unknown keys are ignored, while missing keys keep their defaults so
    /// older or partially written files remain forward-compatible.
    fn parse(contents: &str) -> Option<Self> {
        let mut state = Self::default();
        for line in contents.lines().filter(|line| !line.trim().is_empty()) {
            let (key, value) = line.split_once('=')?;
            match key {
                "version" => {
                    if value != "1" {
                        return None;
                    }
                }
                "last_notebook" => {
                    state.last_notebook = if value.is_empty() {
                        None
                    } else {
                        Some(PathBuf::from(decode_path(value)?))
                    };
                }
                "width" => state.window_width = parse_dimension(value)?,
                "height" => state.window_height = parse_dimension(value)?,
                "maximized" => {
                    state.maximized = match value {
                        "true" => true,
                        "false" => false,
                        _ => return None,
                    };
                }
                "toc_open" => {
                    state.toc_open = match value {
                        "true" => true,
                        "false" => false,
                        _ => return None,
                    };
                }
                _ => {}
            }
        }
        Some(state)
    }
}

/// Parses a saved window dimension within the safe minimum and maximum bounds.
fn parse_dimension(value: &str) -> Option<i32> {
    const MIN_DIMENSION: i32 = 320;
    const MAX_DIMENSION: i32 = 16_384;
    let parsed = value.parse::<i32>().ok()?;
    (MIN_DIMENSION..=MAX_DIMENSION)
        .contains(&parsed)
        .then_some(parsed)
}

/// Percent-encodes path bytes outside an ASCII filename-safe subset.
///
/// The state file is line-oriented, so whitespace, `=`, `%`, and non-UTF-8
/// bytes must be escaped to keep one `key=value` entry per line and preserve
/// arbitrary Unix paths exactly.
fn encode_path(path: &Path) -> String {
    let mut encoded = String::new();
    for byte in path.as_os_str().as_bytes() {
        let is_safe =
            byte.is_ascii_alphanumeric() || matches!(byte, b'/' | b'-' | b'.' | b'_' | b'~');
        if is_safe {
            encoded.push(char::from(*byte));
        } else {
            use std::fmt::Write as _;
            let _ = write!(encoded, "%{byte:02X}");
        }
    }
    encoded
}

/// Reverses percent encoding into raw path bytes, rejecting truncated escapes.
fn decode_path(value: &str) -> Option<OsString> {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            let high = hex_value(*bytes.get(index + 1)?)?;
            let low = hex_value(*bytes.get(index + 2)?)?;
            decoded.push((high << 4) | low);
            index += 3;
        } else {
            decoded.push(bytes[index]);
            index += 1;
        }
    }
    Some(OsString::from_vec(decoded))
}

/// Converts one ASCII hexadecimal digit to its numeric value.
const fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{AppState, DEFAULT_HEIGHT, DEFAULT_WIDTH};
    use crate::test_support::TempDir;
    use std::ffi::OsStr;
    use std::path::PathBuf;

    #[test]
    fn default_state_has_expected_values() {
        let state = AppState::default();
        assert_eq!(state.last_notebook, None);
        assert_eq!(state.window_width, DEFAULT_WIDTH);
        assert_eq!(state.window_height, DEFAULT_HEIGHT);
        assert!(!state.maximized);
        assert!(state.toc_open);
    }

    #[test]
    fn state_round_trips_through_file() {
        let temp = TempDir::new("state");
        let path = temp.path().join("nested").join("state.conf");
        let state = AppState {
            last_notebook: Some(PathBuf::from("/home/user/My Notebooks/ideas & notes")),
            window_width: 1280,
            window_height: 800,
            maximized: true,
            toc_open: false,
        };
        state.save(&path).expect("save succeeds");
        let serialized = std::fs::read_to_string(&path).expect("read saved state");
        assert!(serialized.contains("toc_open=false\n"));
        assert_eq!(AppState::load(&path), state);
    }

    #[test]
    fn explicit_hidden_toc_round_trips_through_file() {
        let temp = TempDir::new("state-toc-hidden");
        let path = temp.path().join("state.conf");
        let state = AppState {
            toc_open: false,
            ..AppState::default()
        };
        state.save(&path).expect("save succeeds");
        assert!(!AppState::load(&path).toc_open);
    }

    #[test]
    fn existing_state_without_toc_open_loads_panel_visible() {
        let temp = TempDir::new("state-legacy");
        let path = temp.path().join("state.conf");
        std::fs::write(
            &path,
            "version=1\nlast_notebook=/home/user/notebook\nwidth=1200\nheight=760\nmaximized=false\n",
        )
        .unwrap();
        let state = AppState::load(&path);
        assert_eq!(
            state.last_notebook,
            Some(PathBuf::from("/home/user/notebook"))
        );
        assert_eq!(state.window_width, 1200);
        assert_eq!(state.window_height, 760);
        assert!(!state.maximized);
        assert!(state.toc_open);
    }

    #[test]
    fn malformed_toc_open_falls_back_to_defaults() {
        let temp = TempDir::new("state-bad-toc");
        let path = temp.path().join("state.conf");
        std::fs::write(
            &path,
            "version=1\nlast_notebook=/home/user/notebook\nwidth=1200\nheight=760\nmaximized=false\ntoc_open=maybe\n",
        )
        .unwrap();
        assert_eq!(AppState::load(&path), AppState::default());
    }

    #[test]
    fn missing_or_malformed_file_falls_back_to_defaults() {
        let temp = TempDir::new("state-bad");
        let missing = temp.path().join("missing.conf");
        assert_eq!(AppState::load(&missing), AppState::default());

        let malformed = temp.path().join("bad.conf");
        std::fs::write(&malformed, "width=oops\nheight=-5\nunknown=value\n").unwrap();
        assert_eq!(AppState::load(&malformed), AppState::default());
    }

    #[test]
    fn failed_save_reports_error() {
        let temp = TempDir::new("state-fail");
        let directory = temp.path().join("as-directory");
        std::fs::create_dir(&directory).unwrap();
        let result = AppState::default().save(&directory);
        assert!(result.is_err());
    }

    #[test]
    fn path_prefers_xdg_state_home_and_falls_back_to_home() {
        let with_xdg = AppState::path_from(
            Some(OsStr::new("/state-home")),
            Some(OsStr::new("/home/user")),
        );
        assert_eq!(
            with_xdg,
            Some(PathBuf::from("/state-home/cartapacio/state.conf"))
        );

        let without_xdg = AppState::path_from(None, Some(OsStr::new("/home/user")));
        assert_eq!(
            without_xdg,
            Some(PathBuf::from(
                "/home/user/.local/state/cartapacio/state.conf"
            ))
        );

        let empty_xdg = AppState::path_from(Some(OsStr::new("")), None);
        assert_eq!(empty_xdg, None);
    }
}
