//! Optional notebook-local configuration stored in `cartapacio.toml`.
//!
//! A notebook root may contain an optional `cartapacio.toml` file with an
//! `initial_page` relative path. Parsing and validation are UI-independent so
//! the shell can load configuration, choose an initial page, and fall back to
//! the namesake initial-page behavior with clear error reporting.

use std::ffi::OsStr;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};

/// Name of the optional configuration file at a notebook root.
pub const CONFIG_FILE_NAME: &str = "cartapacio.toml";

/// Commented template written for newly created notebooks.
const DEFAULT_CONFIG_TEMPLATE: &str = "\
# Cartapacio notebook configuration.
# Uncomment and edit to choose the page opened when this notebook starts.
# Paths are relative to the notebook root; the .md extension is optional.
# initial_page = \"home.md\"
";

/// Parsed notebook configuration values.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NotebookConfig {
    initial_page: Option<PathBuf>,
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
    /// use cartapacio::notebook_config::parse_config;
    ///
    /// let config = parse_config("initial_page = \"home\"\n").unwrap();
    /// assert_eq!(config.initial_page(), Some(Path::new("home.md")));
    /// ```
    #[must_use]
    pub fn initial_page(&self) -> Option<&Path> {
        self.initial_page.as_deref()
    }
}

/// Errors returned while reading, parsing, or creating notebook configuration.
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
    /// The `initial_page` value was invalid.
    #[error("invalid `initial_page`: {reason}")]
    InvalidInitialPage {
        /// Human-readable reason the value was rejected.
        reason: String,
    },
}

/// Returns the configuration file path for a notebook root.
#[must_use]
pub fn config_path(root: &Path) -> PathBuf {
    root.join(CONFIG_FILE_NAME)
}

/// Loads optional configuration from a notebook root.
///
/// A missing file yields the default configuration with no initial page.
///
/// # Errors
///
/// Returns an error when the file exists but cannot be read, is not valid
/// TOML, or contains an invalid `initial_page` value.
pub fn load_config(root: &Path) -> Result<NotebookConfig, NotebookConfigError> {
    let path = config_path(root);
    match fs::read_to_string(&path) {
        Ok(contents) => parse_config(&contents),
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(NotebookConfig::default()),
        Err(source) => Err(NotebookConfigError::Read { path, source }),
    }
}

/// Parses notebook configuration from TOML text.
///
/// Unknown keys are ignored for forward compatibility. A missing
/// `initial_page` yields the default configuration.
///
/// # Errors
///
/// Returns an error when the text is not valid TOML or `initial_page` is not a
/// string or is not a safe relative Markdown page path.
pub fn parse_config(contents: &str) -> Result<NotebookConfig, NotebookConfigError> {
    let table = toml::from_str::<toml::Table>(contents)
        .map_err(|source| NotebookConfigError::Parse { source })?;
    let initial_page = match table.get("initial_page") {
        None => None,
        Some(toml::Value::String(value)) => Some(normalize_initial_page(value)?),
        Some(_) => {
            return Err(invalid_initial_page("expected a string path"));
        }
    };
    Ok(NotebookConfig { initial_page })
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

/// Normalizes and validates a configured initial-page path.
fn normalize_initial_page(value: &str) -> Result<PathBuf, NotebookConfigError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(invalid_initial_page("path cannot be empty"));
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        return Err(invalid_initial_page(
            "path must be relative to the notebook root",
        ));
    }
    let mut relative = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => relative.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(invalid_initial_page("path must stay inside the notebook"));
            }
        }
    }
    if relative.as_os_str().is_empty() {
        return Err(invalid_initial_page("path cannot be empty"));
    }
    match relative.extension() {
        None => {
            relative.set_extension("md");
        }
        Some(extension) if extension == OsStr::new("md") => {}
        Some(_) => {
            return Err(invalid_initial_page(
                "path must point to a Markdown `.md` page",
            ));
        }
    }
    Ok(relative)
}

/// Builds an invalid-initial-page error with a static reason.
fn invalid_initial_page(reason: &str) -> NotebookConfigError {
    NotebookConfigError::InvalidInitialPage {
        reason: reason.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::{
        CONFIG_FILE_NAME, NotebookConfig, NotebookConfigError, config_path, create_default_config,
        load_config, parse_config,
    };
    use crate::notebook::scan_notebook;
    use crate::test_support::TempDir;

    #[test]
    fn parse_config_accepts_relative_paths_and_ignores_unknown_keys() {
        let with_extension = parse_config("initial_page = \"home.md\"\nunknown_setting = true\n")
            .expect("valid config");
        assert_eq!(
            with_extension.initial_page(),
            Some(std::path::Path::new("home.md"))
        );

        let without_extension =
            parse_config("initial_page = \"Projects/Inicio\"\n").expect("valid config");
        assert_eq!(
            without_extension.initial_page(),
            Some(std::path::Path::new("Projects/Inicio.md"))
        );

        let with_current_dir = parse_config("initial_page = \"./home.md\"\n").unwrap();
        assert_eq!(
            with_current_dir.initial_page(),
            Some(std::path::Path::new("home.md"))
        );
    }

    #[test]
    fn parse_config_rejects_malformed_and_unsafe_initial_pages() {
        assert!(matches!(
            parse_config("not valid toml").expect_err("malformed TOML"),
            NotebookConfigError::Parse { .. }
        ));
        for contents in [
            "initial_page = 3\n",
            "initial_page = \"\"\n",
            "initial_page = \"   \"\n",
            "initial_page = \"/absolute/home.md\"\n",
            "initial_page = \"../escape.md\"\n",
            "initial_page = \"Projects/../escape.md\"\n",
            "initial_page = \"home.txt\"\n",
        ] {
            assert!(
                matches!(
                    parse_config(contents).expect_err("invalid initial page"),
                    NotebookConfigError::InvalidInitialPage { .. }
                ),
                "expected invalid initial_page for {contents:?}"
            );
        }
    }

    #[test]
    fn load_config_handles_missing_and_present_files_and_scanning_ignores_config() {
        let temp = TempDir::new("notebook-config-load");
        assert_eq!(
            load_config(temp.path()).expect("missing config defaults"),
            NotebookConfig::default()
        );
        temp.write("home.md", "# Home\n");
        temp.write(CONFIG_FILE_NAME, "initial_page = \"home\"\n");

        let config = load_config(temp.path()).expect("valid config");
        assert_eq!(config.initial_page(), Some(std::path::Path::new("home.md")));
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(notebook.pages.len(), 1);
        assert_eq!(notebook.pages[0].base_path, std::path::Path::new("home"));
    }

    #[test]
    fn create_default_config_writes_template_once_and_preserves_existing_file() {
        let temp = TempDir::new("notebook-config-create");
        assert_eq!(config_path(temp.path()), temp.path().join(CONFIG_FILE_NAME));
        assert!(
            create_default_config(temp.path()).expect("create default config"),
            "first call should create the file"
        );
        let initial = fs::read_to_string(config_path(temp.path())).expect("read template");
        assert!(initial.contains("# initial_page = \"home.md\""));

        temp.write(CONFIG_FILE_NAME, "initial_page = \"start.md\"\n");
        assert!(
            !create_default_config(temp.path()).expect("preserve existing config"),
            "second call must not overwrite the file"
        );
        assert_eq!(
            fs::read_to_string(config_path(temp.path())).unwrap(),
            "initial_page = \"start.md\"\n"
        );
    }

    #[test]
    fn create_default_config_reports_write_errors() {
        let temp = TempDir::new("notebook-config-error");
        let missing_root = temp.path().join("missing");
        assert!(matches!(
            create_default_config(&missing_root).expect_err("missing root fails"),
            NotebookConfigError::Write { .. }
        ));
    }
}
