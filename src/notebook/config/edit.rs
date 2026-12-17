//! Format-preserving, atomic updates to `cartapacio.toml`.
//!
//! Each edit mutates only the targeted key through `toml_edit` so comments,
//! formatting, unknown keys, and unrelated settings remain intact. Existing
//! notebooks only get a new configuration file after an explicit setting
//! change; failed writes leave the original file untouched.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use toml_edit::{Array, DocumentMut, Item, Table, Value};

use super::parse::parse_config;
use super::paths::{
    content_path_is_ignored, folder_path_is_ignored, normalize_folder_path, normalize_markdown_path,
};
use super::{
    CONFIG_FILE_NAME, DEFAULT_CONFIG_TEMPLATE, NotebookConfigError, NotebookConfigLoad, config_path,
};

/// One explicit change requested for a notebook's configuration file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConfigEdit {
    /// Sets or clears the configured initial page.
    SetInitialPage(Option<String>),
    /// Adds one relative folder path to `ignored_folders`.
    AddIgnoredFolder(String),
    /// Removes one relative folder path from `ignored_folders`.
    RemoveIgnoredFolder(String),
    /// Sets or clears `[journal] folder`.
    SetJournalFolder(Option<String>),
    /// Sets or clears `[page] template`.
    SetPageTemplate(Option<String>),
    /// Writes one explicit capability override.
    SetCapabilityOverride {
        /// Registered capability identifier.
        id: String,
        /// Effective enabled state requested for this notebook.
        enabled: bool,
    },
    /// Removes one capability override so the app-wide preference applies.
    RemoveCapabilityOverride {
        /// Registered capability identifier.
        id: String,
    },
    /// Writes one explicit shell plugin override.
    SetPluginOverride {
        /// Registered shell plugin identifier.
        id: String,
        /// Effective enabled state requested for this notebook.
        enabled: bool,
    },
    /// Removes one shell plugin override so the app-wide preference applies.
    RemovePluginOverride {
        /// Registered shell plugin identifier.
        id: String,
    },
}

impl ConfigEdit {
    /// Reports whether applying this edit to a missing file should create it.
    const fn creates_file_on_missing(&self) -> bool {
        matches!(
            self,
            Self::SetInitialPage(Some(_))
                | Self::AddIgnoredFolder(_)
                | Self::SetJournalFolder(Some(_))
                | Self::SetPageTemplate(Some(_))
                | Self::SetCapabilityOverride { .. }
                | Self::SetPluginOverride { .. }
        )
    }
}

/// Applies one format-preserving edit to a notebook's `cartapacio.toml`.
///
/// An existing notebook without `cartapacio.toml` gets a default file only
/// when `edit` explicitly sets a value. Comments, formatting, unknown keys,
/// and unrelated settings are preserved, and writes use a sibling temporary
/// file followed by an atomic rename so failures leave the original intact.
///
/// # Errors
///
/// Returns an error when the existing file cannot be read or parsed, when an
/// edited path is invalid or conflicts with ignored folders, or when the new
/// file cannot be written.
///
/// # Examples
///
/// ```
/// use cartapacio::notebook::config::{ConfigEdit, load_config, update_config};
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-config-edit-{}",
///     std::process::id()
/// ));
/// std::fs::create_dir_all(&root).unwrap();
/// std::fs::write(
///     root.join("cartapacio.toml"),
///     "# keep me\nignored_folders = []\n",
/// )
/// .unwrap();
/// let loaded = update_config(
///     &root,
///     &ConfigEdit::SetCapabilityOverride {
///         id: "mermaid".to_owned(),
///         enabled: false,
///     },
/// )
/// .unwrap();
/// assert_eq!(loaded.config.capability_override("mermaid"), Some(false));
/// let saved = std::fs::read_to_string(root.join("cartapacio.toml")).unwrap();
/// assert!(saved.contains("# keep me"));
/// let _ = std::fs::remove_dir_all(&root);
/// ```
pub fn update_config(
    root: &Path,
    edit: &ConfigEdit,
) -> Result<NotebookConfigLoad, NotebookConfigError> {
    let path = config_path(root);
    let existing = match fs::read_to_string(&path) {
        Ok(contents) => Some(contents),
        Err(source) if source.kind() == std::io::ErrorKind::NotFound => None,
        Err(source) => return Err(NotebookConfigError::Read { path, source }),
    };
    if existing.is_none() && !edit.creates_file_on_missing() {
        return Ok(NotebookConfigLoad::default());
    }
    let contents = existing.unwrap_or_else(|| DEFAULT_CONFIG_TEMPLATE.to_owned());
    let mut document = parse_document(&contents)?;
    let changed = apply_edit(&mut document, edit)?;
    if !changed {
        return parse_config(&contents);
    }
    let serialized = document.to_string();
    atomic_write(&path, serialized.as_bytes())?;
    parse_config(&serialized)
}

/// Parses an editable TOML document, preserving `toml`'s parser error surface.
fn parse_document(contents: &str) -> Result<DocumentMut, NotebookConfigError> {
    let _ = toml::from_str::<toml::Table>(contents)
        .map_err(|source| NotebookConfigError::Parse { source })?;
    contents
        .parse::<DocumentMut>()
        .map_err(|error| NotebookConfigError::InvalidValue {
            key: CONFIG_FILE_NAME.to_owned(),
            reason: format!("cannot edit configuration: {error}"),
        })
}

/// Applies one edit to an editable document and reports whether it changed.
fn apply_edit(document: &mut DocumentMut, edit: &ConfigEdit) -> Result<bool, NotebookConfigError> {
    match edit {
        ConfigEdit::SetInitialPage(Some(raw)) => {
            let path = normalize_markdown_path(raw)
                .map_err(|problem| invalid_value("initial_page", problem.technical_reason()))?;
            let config = parse_config(&document.to_string())?.config;
            if content_path_is_ignored(&path, config.ignored_folders()) {
                return Err(invalid_value(
                    "initial_page",
                    "path is inside an ignored folder",
                ));
            }
            set_string(
                document.as_table_mut(),
                "initial_page",
                path_to_string(&path),
            );
            Ok(true)
        }
        ConfigEdit::SetInitialPage(None) => Ok(remove_key(document.as_table_mut(), "initial_page")),
        ConfigEdit::AddIgnoredFolder(raw) => {
            let path = normalize_folder_path(raw)
                .map_err(|problem| invalid_value("ignored_folders", problem.technical_reason()))?;
            Ok(add_ignored_folder(document, &path))
        }
        ConfigEdit::RemoveIgnoredFolder(raw) => {
            let path = normalize_folder_path(raw)
                .map_err(|problem| invalid_value("ignored_folders", problem.technical_reason()))?;
            Ok(remove_ignored_folder(document, &path))
        }
        ConfigEdit::SetJournalFolder(Some(raw)) => {
            let path = normalize_folder_path(raw)
                .map_err(|problem| invalid_value("journal.folder", problem.technical_reason()))?;
            let config = parse_config(&document.to_string())?.config;
            if folder_path_is_ignored(&path, config.ignored_folders()) {
                return Err(invalid_value(
                    "journal.folder",
                    "folder is inside an ignored folder",
                ));
            }
            let table = ensure_table(document, "journal");
            set_string(table, "folder", path_to_string(&path));
            Ok(true)
        }
        ConfigEdit::SetJournalFolder(None) => {
            let Some(section) = document.as_table_mut().get_mut("journal") else {
                return Ok(false);
            };
            let Some(table) = section.as_table_mut() else {
                return Ok(false);
            };
            Ok(remove_key(table, "folder"))
        }
        ConfigEdit::SetPageTemplate(Some(raw)) => {
            let path = normalize_markdown_path(raw)
                .map_err(|problem| invalid_value("page.template", problem.technical_reason()))?;
            let config = parse_config(&document.to_string())?.config;
            if content_path_is_ignored(&path, config.ignored_folders()) {
                return Err(invalid_value(
                    "page.template",
                    "path is inside an ignored folder",
                ));
            }
            let table = ensure_table(document, "page");
            set_string(table, "template", path_to_string(&path));
            Ok(true)
        }
        ConfigEdit::SetPageTemplate(None) => {
            let Some(section) = document.as_table_mut().get_mut("page") else {
                return Ok(false);
            };
            let Some(table) = section.as_table_mut() else {
                return Ok(false);
            };
            Ok(remove_key(table, "template"))
        }
        ConfigEdit::SetCapabilityOverride { id, enabled } => {
            set_override(document, "capabilities", id, *enabled);
            Ok(true)
        }
        ConfigEdit::RemoveCapabilityOverride { id } => {
            Ok(remove_override(document, "capabilities", id))
        }
        ConfigEdit::SetPluginOverride { id, enabled } => {
            set_override(document, "plugins", id, *enabled);
            Ok(true)
        }
        ConfigEdit::RemovePluginOverride { id } => Ok(remove_override(document, "plugins", id)),
    }
}

/// Builds an invalid-value error for a configuration edit.
fn invalid_value(key: &str, reason: impl Into<String>) -> NotebookConfigError {
    NotebookConfigError::InvalidValue {
        key: key.to_owned(),
        reason: reason.into(),
    }
}

/// Formats a normalized relative path for TOML storage using forward slashes.
fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Returns the mutable table for `key`, replacing a non-table value if necessary.
fn ensure_table<'a>(document: &'a mut DocumentMut, key: &str) -> &'a mut Table {
    let item = document
        .as_table_mut()
        .entry(key)
        .or_insert_with(|| Item::Table(Table::new()));
    if !matches!(item, Item::Table(_)) {
        *item = Item::Table(Table::new());
    }
    match item {
        Item::Table(table) => table,
        _ => unreachable!("non-table item was just replaced with a table"),
    }
}

/// Sets a string key while preserving existing value decoration when possible.
fn set_string(table: &mut Table, key: &str, value: String) {
    let replacement = Value::from(value);
    set_value(table, key, replacement);
}

/// Sets a table key to `replacement`, preserving existing value decoration.
fn set_value(table: &mut Table, key: &str, mut replacement: Value) {
    if let Some(item) = table.get_mut(key) {
        match item {
            Item::Value(existing) => {
                *replacement.decor_mut() = existing.decor().clone();
                *existing = replacement;
            }
            _ => *item = Item::Value(replacement),
        }
    } else {
        table.insert(key, Item::Value(replacement));
    }
}

/// Removes a key when present and reports whether anything changed.
fn remove_key(table: &mut Table, key: &str) -> bool {
    table.remove(key).is_some()
}

/// Writes one explicit boolean override into a table section.
fn set_override(document: &mut DocumentMut, section: &str, id: &str, enabled: bool) {
    let table = ensure_table(document, section);
    set_value(table, id, Value::from(enabled));
}

/// Removes one override key from a table section when present.
fn remove_override(document: &mut DocumentMut, section: &str, id: &str) -> bool {
    let Some(section) = document.as_table_mut().get_mut(section) else {
        return false;
    };
    let Some(table) = section.as_table_mut() else {
        return false;
    };
    remove_key(table, id)
}

/// Adds one normalized folder path to `ignored_folders`, replacing invalid shapes.
fn add_ignored_folder(document: &mut DocumentMut, path: &Path) -> bool {
    let value = path_to_string(path);
    let table = document.as_table_mut();
    let Some(item) = table.get_mut("ignored_folders") else {
        let mut array = Array::new();
        array.push(value);
        table.insert("ignored_folders", Item::Value(Value::Array(array)));
        return true;
    };
    let Some(array) = item.as_value_mut().and_then(Value::as_array_mut) else {
        let mut array = Array::new();
        array.push(value);
        *item = Item::Value(Value::Array(array));
        return true;
    };
    if ignored_array_contains(array, path) {
        return false;
    }
    array.push(value);
    true
}

/// Removes one normalized folder path from `ignored_folders` when present.
fn remove_ignored_folder(document: &mut DocumentMut, path: &Path) -> bool {
    let Some(item) = document.as_table_mut().get_mut("ignored_folders") else {
        return false;
    };
    let Some(array) = item.as_value_mut().and_then(Value::as_array_mut) else {
        return false;
    };
    let Some(index) = array.iter().position(|entry| {
        entry
            .as_str()
            .is_some_and(|raw| normalize_folder_path(raw).ok().as_deref() == Some(path))
    }) else {
        return false;
    };
    array.remove(index);
    true
}

/// Reports whether an `ignored_folders` array already contains the normalized path.
fn ignored_array_contains(array: &Array, path: &Path) -> bool {
    array.iter().any(|entry| {
        entry
            .as_str()
            .is_some_and(|raw| normalize_folder_path(raw).ok().as_deref() == Some(path))
    })
}

/// Atomically writes configuration bytes through a sibling temporary file.
fn atomic_write(path: &Path, contents: &[u8]) -> Result<(), NotebookConfigError> {
    let temporary = temporary_path(path);
    if let Err(source) = fs::write(&temporary, contents) {
        let _ = fs::remove_file(&temporary);
        return Err(NotebookConfigError::Write {
            path: path.to_path_buf(),
            source,
        });
    }
    if let Err(source) = fs::rename(&temporary, path) {
        let _ = fs::remove_file(&temporary);
        return Err(NotebookConfigError::Write {
            path: path.to_path_buf(),
            source,
        });
    }
    Ok(())
}

/// Builds a hidden temporary sibling path for atomic configuration replacement.
fn temporary_path(path: &Path) -> PathBuf {
    static NEXT_ID: AtomicU64 = AtomicU64::new(0);
    let parent = path.parent().unwrap_or_else(|| Path::new(""));
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    parent.join(format!(
        ".{CONFIG_FILE_NAME}.tmp-{}-{id}",
        std::process::id()
    ))
}
