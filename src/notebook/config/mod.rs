//! Optional notebook-local configuration stored in `cartapacio.toml`.
//!
//! A notebook root may contain an optional `cartapacio.toml` file with
//! `initial_page`, `ignored_folders`, `[journal] folder`, `[page] template`,
//! `[capabilities]`, and `[plugins]` settings. Parsing and validation are
//! UI-independent and report per-key diagnostics so one invalid value does not
//! discard unrelated valid settings. Format-preserving updates are provided by
//! [`update_config`].

use std::collections::BTreeMap;
use std::fmt;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

mod edit;
mod parse;
mod paths;
#[cfg(test)]
mod tests;

pub use edit::{ConfigEdit, update_config};
pub use parse::{load_config, parse_config};
pub use paths::{content_path_is_ignored, folder_path_is_ignored};

/// Name of the optional configuration file at a notebook root.
pub const CONFIG_FILE_NAME: &str = "cartapacio.toml";

/// Default relative folder used for journal notes when none is configured.
pub const DEFAULT_JOURNAL_FOLDER: &str = "Journal";

/// Default configuration template written for newly created notebooks.
///
/// Own settings are explicit, while optional paths and capability or plugin
/// overrides remain commented out so new notebooks inherit app-wide
/// preferences until the user overrides them.
pub(crate) const DEFAULT_CONFIG_TEMPLATE: &str = "\
# Cartapacio notebook configuration.
# Settings in this file apply only to this notebook.

# Open this page first when the notebook starts.
# Relative paths are relative to the notebook root; .md is optional.
# initial_page = \"home.md\"

# Relative folder paths hidden from the notebook without deleting files.
ignored_folders = []

# New pages keep their automatic title heading and append this page's body.
# [page]
# template = \"Templates/Page.md\"

# Folder for journal notes; the year/month/date layout is preserved.
[journal]
folder = \"Journal\"

# Optional per-notebook capability overrides. Uncomment to override Preferences;
# remove an override to inherit the app-wide preference again.
# [capabilities]
# mermaid = false

# Optional per-notebook shell plugin overrides. Uncomment to override Preferences;
# remove an override to inherit the app-wide preference again.
# [plugins]
# tasks-explorer = false
";

/// Parsed and validated notebook configuration values.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NotebookConfig {
    initial_page: Option<PathBuf>,
    ignored_folders: Vec<PathBuf>,
    journal_folder: Option<PathBuf>,
    page_template: Option<PathBuf>,
    capability_overrides: BTreeMap<String, bool>,
    plugin_overrides: BTreeMap<String, bool>,
}

impl NotebookConfig {
    /// Returns the configured initial page as a notebook-relative Markdown path.
    ///
    /// Paths are normalized with a `.md` extension even when the configuration
    /// omitted it.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::path::Path;
    ///
    /// use cartapacio::notebook::config::parse_config;
    ///
    /// let loaded = parse_config("initial_page = \"home\"\n").unwrap();
    /// assert_eq!(loaded.config.initial_page(), Some(Path::new("home.md")));
    /// ```
    #[must_use]
    pub fn initial_page(&self) -> Option<&Path> {
        self.initial_page.as_deref()
    }

    /// Returns normalized relative folders excluded from the notebook.
    #[must_use]
    pub fn ignored_folders(&self) -> &[PathBuf] {
        &self.ignored_folders
    }

    /// Returns the configured journal folder, or `None` to use the default.
    #[must_use]
    pub fn journal_folder(&self) -> Option<&Path> {
        self.journal_folder.as_deref()
    }

    /// Returns the configured page template as a notebook-relative Markdown path.
    #[must_use]
    pub fn page_template(&self) -> Option<&Path> {
        self.page_template.as_deref()
    }

    /// Returns explicit capability overrides keyed by identifier.
    #[must_use]
    pub const fn capability_overrides(&self) -> &BTreeMap<String, bool> {
        &self.capability_overrides
    }

    /// Returns explicit shell plugin overrides keyed by identifier.
    #[must_use]
    pub const fn plugin_overrides(&self) -> &BTreeMap<String, bool> {
        &self.plugin_overrides
    }

    /// Returns one explicit capability override when present.
    #[must_use]
    pub fn capability_override(&self, id: &str) -> Option<bool> {
        self.capability_overrides.get(id).copied()
    }

    /// Returns one explicit shell plugin override when present.
    #[must_use]
    pub fn plugin_override(&self, id: &str) -> Option<bool> {
        self.plugin_overrides.get(id).copied()
    }
}

/// One non-fatal configuration problem tied to a specific setting.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigDiagnostic {
    /// Setting key or section path such as `initial_page` or `journal.folder`.
    pub key: String,
    /// Human-readable explanation of why the setting was ignored.
    pub reason: String,
}

impl ConfigDiagnostic {
    /// Creates a diagnostic for one configuration key.
    fn new(key: impl Into<String>, reason: impl Into<String>) -> Self {
        Self {
            key: key.into(),
            reason: reason.into(),
        }
    }

    /// Returns a concise user-facing message for this diagnostic.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::notebook::config::parse_config;
    ///
    /// let loaded = parse_config("initial_page = 3\n").unwrap();
    /// assert!(loaded.diagnostics[0].message().contains("initial_page"));
    /// ```
    #[must_use]
    pub fn message(&self) -> String {
        format!("invalid `{}`: {}", self.key, self.reason)
    }
}

impl fmt::Display for ConfigDiagnostic {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "invalid `{}`: {}", self.key, self.reason)
    }
}

/// Result of loading optional notebook configuration.
///
/// `config` contains only valid settings; `diagnostics` lists per-key values
/// that were ignored while the remaining valid settings still apply.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NotebookConfigLoad {
    /// Valid normalized configuration values.
    pub config: NotebookConfig,
    /// Per-key diagnostics for ignored settings in valid TOML.
    pub diagnostics: Vec<ConfigDiagnostic>,
}

impl NotebookConfigLoad {
    /// Reports whether every configured setting was valid.
    #[must_use]
    pub const fn is_clean(&self) -> bool {
        self.diagnostics.is_empty()
    }
}

/// Errors returned while reading, parsing, updating, or creating configuration.
#[derive(Debug, thiserror::Error)]
pub enum NotebookConfigError {
    /// The configuration file could not be read.
    #[error("cannot read {path}: {source}")]
    Read {
        /// Path of the configuration file.
        path: PathBuf,
        /// Underlying filesystem error.
        #[source]
        source: io::Error,
    },
    /// The configuration file could not be created or written.
    #[error("cannot write {path}: {source}")]
    Write {
        /// Path of the configuration file.
        path: PathBuf,
        /// Underlying filesystem error.
        #[source]
        source: io::Error,
    },
    /// The file contents were not valid TOML.
    #[error("invalid TOML in notebook configuration: {source}")]
    Parse {
        /// Underlying TOML parser error.
        #[source]
        source: toml::de::Error,
    },
    /// A requested configuration edit supplied an invalid value.
    #[error("invalid `{key}`: {reason}")]
    InvalidValue {
        /// Setting key that rejected the value.
        key: String,
        /// Human-readable reason the value was rejected.
        reason: String,
    },
}

/// Returns the configuration file path for a notebook root.
#[must_use]
pub fn config_path(root: &Path) -> PathBuf {
    root.join(CONFIG_FILE_NAME)
}

/// Creates a default `cartapacio.toml` in a new notebook root if absent.
///
/// Returns `true` when a new file was written and `false` when an existing
/// configuration file was preserved. A partially written new file is removed
/// on failure.
///
/// # Errors
///
/// Returns an error when the file cannot be created or written.
pub fn create_default_config(root: &Path) -> Result<bool, NotebookConfigError> {
    let path = config_path(root);
    match OpenOptions::new().write(true).create_new(true).open(&path) {
        Ok(mut file) => {
            if let Err(source) = file.write_all(DEFAULT_CONFIG_TEMPLATE.as_bytes()) {
                drop(file);
                let _ = fs::remove_file(&path);
                return Err(NotebookConfigError::Write { path, source });
            }
            Ok(true)
        }
        Err(source) if source.kind() == io::ErrorKind::AlreadyExists => Ok(false),
        Err(source) => Err(NotebookConfigError::Write { path, source }),
    }
}
