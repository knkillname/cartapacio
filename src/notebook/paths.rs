//! Path validation and folder-resolution helpers for notebook mutations.
//!
//! These helpers reject hidden or escaping components, symlinks, and invalid
//! parent pages before filesystem operations run.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use super::{NoteManagementError, page_content_path};

/// Canonicalizes the notebook root so later containment checks compare absolute paths.
pub(super) fn canonical_root(root: &Path) -> Result<PathBuf, NoteManagementError> {
    fs::canonicalize(root).map_err(|source| io_error(root, source))
}

/// Rejects absolute paths, hidden components, `.`, `..`, and rooted or prefixed paths.
pub(super) fn validate_relative_path(relative: &Path) -> Result<(), NoteManagementError> {
    if relative.is_absolute() {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("path must be relative: {}", relative.display()),
        });
    }
    for component in relative.components() {
        match component {
            Component::Normal(name) => {
                if name.to_string_lossy().starts_with('.') {
                    return Err(NoteManagementError::InvalidPath {
                        reason: format!("hidden path is not allowed: {}", relative.display()),
                    });
                }
            }
            Component::Prefix(_)
            | Component::RootDir
            | Component::CurDir
            | Component::ParentDir => {
                return Err(NoteManagementError::InvalidPath {
                    reason: format!("invalid path component: {}", relative.display()),
                });
            }
        }
    }
    Ok(())
}

/// Validates a non-empty notebook-relative page base path.
pub(super) fn validate_page_relative(page_base: &Path) -> Result<(), NoteManagementError> {
    if page_base.as_os_str().is_empty() {
        return Err(NoteManagementError::InvalidPath {
            reason: "page path cannot be empty".to_owned(),
        });
    }
    validate_relative_path(page_base)
}

/// Validates a relative note path and requires a `.md` file extension.
pub(super) fn validate_note_relative(note_path: &Path) -> Result<(), NoteManagementError> {
    validate_relative_path(note_path)?;
    let Some(file_name) = note_path.file_name() else {
        return Err(NoteManagementError::InvalidPath {
            reason: "note path has no file name".to_owned(),
        });
    };
    if Path::new(file_name).extension() != Some(OsStr::new("md")) {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("note must be a .md file: {}", note_path.display()),
        });
    }
    Ok(())
}

/// Rejects symlink or non-directory components along an existing relative path.
pub(super) fn validate_existing_components(
    root: &Path,
    relative: &Path,
) -> Result<(), NoteManagementError> {
    let mut current = root.to_path_buf();
    for component in relative.components() {
        let Component::Normal(name) = component else {
            continue;
        };
        current.push(name);
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err(NoteManagementError::InvalidPath {
                    reason: format!("symlink is not allowed: {}", relative.display()),
                });
            }
            Ok(_) => {}
            Err(source) if source.kind() == io::ErrorKind::NotFound => break,
            Err(source) => return Err(io_error(&current, source)),
        }
    }
    Ok(())
}

/// Resolves the folder holding a parent page's subpages.
///
/// The parent may be the root, an existing folder, or a content-only page whose
/// sibling folder does not exist yet and will be created by the caller.
pub(super) fn resolve_parent_page_folder(
    root: &Path,
    parent_base: &Path,
) -> Result<PathBuf, NoteManagementError> {
    validate_relative_path(parent_base)?;
    if parent_base.as_os_str().is_empty() {
        return Ok(root.to_path_buf());
    }
    let components: Vec<OsString> = parent_base
        .components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    let mut current = root.to_path_buf();
    for (index, component) in components.iter().enumerate() {
        current.push(component);
        let is_last = index + 1 == components.len();
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err(NoteManagementError::InvalidPath {
                    reason: format!("symlink is not allowed: {}", parent_base.display()),
                });
            }
            Ok(metadata) if metadata.is_dir() => {}
            Ok(_) if is_last => {
                let content = root.join(page_content_path(parent_base));
                match fs::symlink_metadata(&content) {
                    Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {}
                    Ok(_) => {
                        return Err(NoteManagementError::InvalidPath {
                            reason: format!(
                                "parent page content is invalid: {}",
                                parent_base.display()
                            ),
                        });
                    }
                    Err(source) if source.kind() == io::ErrorKind::NotFound => {
                        return Err(NoteManagementError::SectionNotFound {
                            path: parent_base.to_path_buf(),
                        });
                    }
                    Err(source) => return Err(io_error(&content, source)),
                }
            }
            Ok(_) => {
                return Err(NoteManagementError::SectionNotFound {
                    path: parent_base.to_path_buf(),
                });
            }
            Err(source) if source.kind() == io::ErrorKind::NotFound => {
                if is_last {
                    let content = root.join(page_content_path(parent_base));
                    match fs::symlink_metadata(&content) {
                        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {}
                        Ok(_) => {
                            return Err(NoteManagementError::InvalidPath {
                                reason: format!(
                                    "parent page content is invalid: {}",
                                    parent_base.display()
                                ),
                            });
                        }
                        Err(source) if source.kind() == io::ErrorKind::NotFound => {
                            return Err(NoteManagementError::SectionNotFound {
                                path: parent_base.to_path_buf(),
                            });
                        }
                        Err(source) => return Err(io_error(&content, source)),
                    }
                } else {
                    return Err(NoteManagementError::SectionNotFound {
                        path: parent_base.to_path_buf(),
                    });
                }
            }
            Err(source) => return Err(io_error(&current, source)),
        }
    }
    Ok(current)
}

/// Resolves an existing real folder relative to the notebook root.
pub(super) fn resolve_existing_folder(
    root: &Path,
    relative: &Path,
) -> Result<PathBuf, NoteManagementError> {
    validate_relative_path(relative)?;
    if relative.as_os_str().is_empty() {
        return Ok(root.to_path_buf());
    }
    let mut current = root.to_path_buf();
    for component in relative.components() {
        let Component::Normal(name) = component else {
            continue;
        };
        current.push(name);
        let metadata = fs::symlink_metadata(&current).map_err(|source| {
            if source.kind() == io::ErrorKind::NotFound {
                NoteManagementError::SectionNotFound {
                    path: relative.to_path_buf(),
                }
            } else {
                io_error(&current, source)
            }
        })?;
        if metadata.file_type().is_symlink() {
            return Err(NoteManagementError::InvalidPath {
                reason: format!("symlink is not allowed: {}", relative.display()),
            });
        }
        if !metadata.is_dir() {
            return Err(NoteManagementError::SectionNotFound {
                path: relative.to_path_buf(),
            });
        }
    }
    Ok(current)
}

/// Wraps an IO error with the path that caused it.
pub(super) fn io_error(path: &Path, source: io::Error) -> NoteManagementError {
    NoteManagementError::Io {
        path: path.to_path_buf(),
        source,
    }
}

/// Fails with [`NoteManagementError::AlreadyExists`] when any entry occupies `target`.
///
/// Uses `symlink_metadata` so dangling symlinks also count as occupied.
pub(super) fn ensure_target_free(target: &Path) -> Result<(), NoteManagementError> {
    match fs::symlink_metadata(target) {
        Ok(_) => Err(NoteManagementError::AlreadyExists),
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(io_error(target, source)),
    }
}
