//! Relative path normalization and ignored-folder matching for configuration.
//!
//! These helpers keep configured paths inside the notebook root and apply the
//! same ignored-folder rules to configured pages, folders, links, and scans.

use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};

/// Normalizes a relative Markdown page path, appending `.md` when omitted.
pub(super) fn normalize_markdown_path(value: &str) -> Result<PathBuf, String> {
    let mut path = normalize_relative_path(value)?;
    match path.extension() {
        None => {
            path.set_extension("md");
        }
        Some(extension) if extension == OsStr::new("md") => {}
        Some(_) => {
            return Err("path must point to a Markdown `.md` page".to_owned());
        }
    }
    Ok(path)
}

/// Normalizes a relative folder path inside the notebook.
pub(super) fn normalize_folder_path(value: &str) -> Result<PathBuf, String> {
    normalize_relative_path(value)
}

/// Normalizes a safe relative path with no hidden, root, or parent components.
fn normalize_relative_path(value: &str) -> Result<PathBuf, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("path cannot be empty".to_owned());
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        return Err("path must be relative to the notebook root".to_owned());
    }
    let mut relative = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => {
                if part.to_string_lossy().starts_with('.') {
                    return Err("path cannot include hidden components".to_owned());
                }
                relative.push(part);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("path must stay inside the notebook".to_owned());
            }
        }
    }
    if relative.as_os_str().is_empty() {
        return Err("path cannot be empty".to_owned());
    }
    Ok(relative)
}

/// Reports whether a normalized content path is hidden by an ignored folder.
///
/// Both the path itself and its page base path are checked so a sibling
/// content file such as `Archive.md` is hidden by an ignored `Archive` folder.
///
/// # Examples
///
/// ```
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::config::content_path_is_ignored;
///
/// let ignored = [PathBuf::from("Archive")];
/// assert!(content_path_is_ignored(Path::new("Archive.md"), &ignored));
/// assert!(content_path_is_ignored(Path::new("Archive/Page.md"), &ignored));
/// assert!(!content_path_is_ignored(Path::new("Home.md"), &ignored));
/// ```
#[must_use]
pub fn content_path_is_ignored(path: &Path, ignored_folders: &[PathBuf]) -> bool {
    let parent = path.parent().unwrap_or_else(|| Path::new(""));
    let base = path.file_stem().map_or_else(
        || path.to_path_buf(),
        |stem| {
            if parent.as_os_str().is_empty() {
                PathBuf::from(stem)
            } else {
                parent.join(stem)
            }
        },
    );
    folder_path_is_ignored(&base, ignored_folders) || folder_path_is_ignored(path, ignored_folders)
}

/// Reports whether a normalized path equals or lies inside an ignored folder.
///
/// # Examples
///
/// ```
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::config::folder_path_is_ignored;
///
/// let ignored = [PathBuf::from("Projects/Drafts")];
/// assert!(folder_path_is_ignored(Path::new("Projects/Drafts"), &ignored));
/// assert!(folder_path_is_ignored(Path::new("Projects/Drafts/Old"), &ignored));
/// assert!(!folder_path_is_ignored(Path::new("Projects/Plan"), &ignored));
/// ```
#[must_use]
pub fn folder_path_is_ignored(path: &Path, ignored_folders: &[PathBuf]) -> bool {
    ignored_folders
        .iter()
        .any(|ignored| path == ignored || path.starts_with(ignored))
}
