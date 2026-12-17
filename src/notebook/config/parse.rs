//! TOML loading and per-key validation for notebook configuration.
//!
//! Malformed TOML and unreadable files remain fatal errors, while invalid
//! values inside valid TOML become diagnostics so unrelated settings still
//! apply.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use super::paths::{
    content_path_is_ignored, folder_path_is_ignored, normalize_folder_path, normalize_markdown_path,
};
use super::{
    ConfigDiagnostic, ConfigProblem, NotebookConfig, NotebookConfigError, NotebookConfigLoad,
    config_path,
};

/// Loads optional configuration from a notebook root.
///
/// A missing file yields the default configuration with no diagnostics.
///
/// # Errors
///
/// Returns an error when the file exists but cannot be read or is not valid
/// TOML. Invalid individual settings in valid TOML are returned as diagnostics
/// inside [`NotebookConfigLoad`] rather than as errors.
///
/// # Examples
///
/// ```
/// use cartapacio::notebook::config::{NotebookConfigLoad, load_config};
///
/// let temp = std::env::temp_dir().join(format!(
///     "cartapacio-config-example-{}",
///     std::process::id()
/// ));
/// std::fs::create_dir_all(&temp).unwrap();
/// std::fs::write(temp.join("cartapacio.toml"), "ignored_folders = 3\n").unwrap();
/// let loaded = load_config(&temp).unwrap();
/// assert!(!loaded.is_clean());
/// assert_eq!(loaded.config, cartapacio::notebook::config::NotebookConfig::default());
/// let _ = std::fs::remove_dir_all(&temp);
/// ```
pub fn load_config(root: &Path) -> Result<NotebookConfigLoad, NotebookConfigError> {
    let path = config_path(root);
    match fs::read_to_string(&path) {
        Ok(contents) => parse_config(&contents),
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            Ok(NotebookConfigLoad::default())
        }
        Err(source) => Err(NotebookConfigError::Read { path, source }),
    }
}

/// Parses notebook configuration from TOML text.
///
/// Unknown keys are ignored for forward compatibility. Missing settings use
/// their defaults. Invalid values for known settings are reported as
/// diagnostics and ignored individually while other valid settings apply.
///
/// # Errors
///
/// Returns an error when the text is not valid TOML.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::config::parse_config;
///
/// let loaded = parse_config(
///     "initial_page = \"home\"\nignored_folders = [\"Archive\"]\n[journal]\nfolder = \"Diario\"\n",
/// )
/// .unwrap();
/// assert!(loaded.is_clean());
/// assert_eq!(loaded.config.initial_page(), Some(Path::new("home.md")));
/// assert_eq!(loaded.config.journal_folder(), Some(Path::new("Diario")));
/// ```
pub fn parse_config(contents: &str) -> Result<NotebookConfigLoad, NotebookConfigError> {
    let table = toml::from_str::<toml::Table>(contents)
        .map_err(|source| NotebookConfigError::Parse { source })?;
    let mut diagnostics = Vec::new();
    let ignored_folders = parse_ignored_folders(table.get("ignored_folders"), &mut diagnostics);
    let initial_page = parse_initial_page(&table, &ignored_folders, &mut diagnostics);
    let journal_folder = parse_journal_folder(&table, &ignored_folders, &mut diagnostics);
    let page_template = parse_page_template(&table, &ignored_folders, &mut diagnostics);
    let capability_overrides =
        parse_overrides(table.get("capabilities"), "capabilities", &mut diagnostics);
    let plugin_overrides = parse_overrides(table.get("plugins"), "plugins", &mut diagnostics);
    Ok(NotebookConfigLoad {
        config: NotebookConfig {
            initial_page,
            ignored_folders,
            journal_folder,
            page_template,
            capability_overrides,
            plugin_overrides,
        },
        diagnostics,
    })
}

/// Parses and validates top-level `ignored_folders` entries individually.
fn parse_ignored_folders(
    value: Option<&toml::Value>,
    diagnostics: &mut Vec<ConfigDiagnostic>,
) -> Vec<PathBuf> {
    let Some(value) = value else {
        return Vec::new();
    };
    let toml::Value::Array(entries) = value else {
        diagnostics.push(ConfigDiagnostic::new(
            "ignored_folders",
            ConfigProblem::ExpectedFolderArray,
        ));
        return Vec::new();
    };
    let mut folders = Vec::new();
    for (index, entry) in entries.iter().enumerate() {
        let position = index + 1;
        match entry {
            toml::Value::String(raw) => match normalize_folder_path(raw) {
                Ok(path) => {
                    if !folders.contains(&path) {
                        folders.push(path);
                    }
                }
                Err(problem) => diagnostics.push(ConfigDiagnostic::new(
                    "ignored_folders",
                    ConfigProblem::FolderEntryInvalidPath { position, problem },
                )),
            },
            _ => diagnostics.push(ConfigDiagnostic::new(
                "ignored_folders",
                ConfigProblem::FolderEntryNotString { position },
            )),
        }
    }
    folders
}

/// Parses the top-level `initial_page` path and rejects ignored-folder conflicts.
fn parse_initial_page(
    table: &toml::Table,
    ignored_folders: &[PathBuf],
    diagnostics: &mut Vec<ConfigDiagnostic>,
) -> Option<PathBuf> {
    let value = table.get("initial_page")?;
    let toml::Value::String(raw) = value else {
        diagnostics.push(ConfigDiagnostic::new(
            "initial_page",
            ConfigProblem::ExpectedStringPath,
        ));
        return None;
    };
    match normalize_markdown_path(raw) {
        Ok(path) if content_path_is_ignored(&path, ignored_folders) => {
            diagnostics.push(ConfigDiagnostic::new(
                "initial_page",
                ConfigProblem::PathInsideIgnoredFolder,
            ));
            None
        }
        Ok(path) => Some(path),
        Err(problem) => {
            diagnostics.push(ConfigDiagnostic::new(
                "initial_page",
                ConfigProblem::InvalidPath { problem },
            ));
            None
        }
    }
}

/// Parses `[journal] folder` and rejects ignored-folder conflicts.
fn parse_journal_folder(
    table: &toml::Table,
    ignored_folders: &[PathBuf],
    diagnostics: &mut Vec<ConfigDiagnostic>,
) -> Option<PathBuf> {
    let section = match table.get("journal") {
        None => return None,
        Some(toml::Value::Table(section)) => section,
        Some(_) => {
            diagnostics.push(ConfigDiagnostic::new(
                "journal",
                ConfigProblem::ExpectedTable,
            ));
            return None;
        }
    };
    let value = section.get("folder")?;
    let toml::Value::String(raw) = value else {
        diagnostics.push(ConfigDiagnostic::new(
            "journal.folder",
            ConfigProblem::ExpectedStringFolderPath,
        ));
        return None;
    };
    match normalize_folder_path(raw) {
        Ok(path) if folder_path_is_ignored(&path, ignored_folders) => {
            diagnostics.push(ConfigDiagnostic::new(
                "journal.folder",
                ConfigProblem::FolderInsideIgnoredFolder,
            ));
            None
        }
        Ok(path) => Some(path),
        Err(problem) => {
            diagnostics.push(ConfigDiagnostic::new(
                "journal.folder",
                ConfigProblem::InvalidPath { problem },
            ));
            None
        }
    }
}

/// Parses `[page] template` and rejects ignored-folder conflicts.
fn parse_page_template(
    table: &toml::Table,
    ignored_folders: &[PathBuf],
    diagnostics: &mut Vec<ConfigDiagnostic>,
) -> Option<PathBuf> {
    let section = match table.get("page") {
        None => return None,
        Some(toml::Value::Table(section)) => section,
        Some(_) => {
            diagnostics.push(ConfigDiagnostic::new("page", ConfigProblem::ExpectedTable));
            return None;
        }
    };
    let value = section.get("template")?;
    let toml::Value::String(raw) = value else {
        diagnostics.push(ConfigDiagnostic::new(
            "page.template",
            ConfigProblem::ExpectedStringPath,
        ));
        return None;
    };
    match normalize_markdown_path(raw) {
        Ok(path) if content_path_is_ignored(&path, ignored_folders) => {
            diagnostics.push(ConfigDiagnostic::new(
                "page.template",
                ConfigProblem::PathInsideIgnoredFolder,
            ));
            None
        }
        Ok(path) => Some(path),
        Err(problem) => {
            diagnostics.push(ConfigDiagnostic::new(
                "page.template",
                ConfigProblem::InvalidPath { problem },
            ));
            None
        }
    }
}

/// Parses boolean override tables such as `[capabilities]` and `[plugins]`.
fn parse_overrides(
    value: Option<&toml::Value>,
    section: &str,
    diagnostics: &mut Vec<ConfigDiagnostic>,
) -> BTreeMap<String, bool> {
    let Some(value) = value else {
        return BTreeMap::new();
    };
    let toml::Value::Table(table) = value else {
        diagnostics.push(ConfigDiagnostic::new(section, ConfigProblem::ExpectedTable));
        return BTreeMap::new();
    };
    let mut overrides = BTreeMap::new();
    for (id, value) in table {
        match value {
            toml::Value::Boolean(enabled) => {
                overrides.insert(id.clone(), *enabled);
            }
            _ => diagnostics.push(ConfigDiagnostic::new(
                format!("{section}.{id}"),
                ConfigProblem::ExpectedBoolean,
            )),
        }
    }
    overrides
}
