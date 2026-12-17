//! Path validation and folder-resolution helpers for notebook mutations.
//!
//! These helpers reject hidden or escaping components, symlinks, and invalid
//! parent pages before filesystem operations run.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use crate::document::note::{HeaderInspection, inspect_note_file_header};

use super::{NoteManagementError, PathProblem, page_content_path};

/// Canonicalizes the notebook root so later containment checks compare absolute paths.
pub(super) fn canonical_root(root: &Path) -> Result<PathBuf, NoteManagementError> {
    fs::canonicalize(root).map_err(|source| io_error(root, source))
}

/// Rejects absolute paths, hidden components, `.`, `..`, and rooted or prefixed paths.
pub(super) fn validate_relative_path(relative: &Path) -> Result<(), NoteManagementError> {
    if relative.is_absolute() {
        return Err(NoteManagementError::InvalidPath {
            problem: PathProblem::Absolute(relative.to_path_buf()),
        });
    }
    for component in relative.components() {
        match component {
            Component::Normal(name) => {
                if name.to_string_lossy().starts_with('.') {
                    return Err(NoteManagementError::InvalidPath {
                        problem: PathProblem::Hidden(relative.to_path_buf()),
                    });
                }
            }
            Component::Prefix(_)
            | Component::RootDir
            | Component::CurDir
            | Component::ParentDir => {
                return Err(NoteManagementError::InvalidPath {
                    problem: PathProblem::InvalidComponent(relative.to_path_buf()),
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
            problem: PathProblem::EmptyPage,
        });
    }
    validate_relative_path(page_base)
}

/// Validates a relative note path and requires a `.md` file extension.
pub(super) fn validate_note_relative(note_path: &Path) -> Result<(), NoteManagementError> {
    validate_relative_path(note_path)?;
    let Some(file_name) = note_path.file_name() else {
        return Err(NoteManagementError::InvalidPath {
            problem: PathProblem::NoteMissingFileName(note_path.to_path_buf()),
        });
    };
    if Path::new(file_name).extension() != Some(OsStr::new("md")) {
        return Err(NoteManagementError::InvalidPath {
            problem: PathProblem::NotMarkdown(note_path.to_path_buf()),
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
                    problem: PathProblem::Symlink(relative.to_path_buf()),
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
                    problem: PathProblem::Symlink(parent_base.to_path_buf()),
                });
            }
            Ok(metadata) if metadata.is_dir() => {}
            Ok(_) if is_last => return validate_parent_content(root, parent_base),
            Ok(_) => {
                return Err(NoteManagementError::SectionNotFound {
                    path: parent_base.to_path_buf(),
                });
            }
            Err(source) if source.kind() == io::ErrorKind::NotFound => {
                if is_last {
                    return validate_parent_content(root, parent_base);
                }
                return Err(NoteManagementError::SectionNotFound {
                    path: parent_base.to_path_buf(),
                });
            }
            Err(source) => return Err(io_error(&current, source)),
        }
    }
    Ok(current)
}

/// Validates that a content-only parent page has a marker-valid sibling note file.
fn validate_parent_content(
    root: &Path,
    parent_base: &Path,
) -> Result<PathBuf, NoteManagementError> {
    let content = root.join(page_content_path(parent_base));
    match fs::symlink_metadata(&content) {
        Ok(meta) if meta.is_file() && !meta.file_type().is_symlink() => {
            if matches!(
                inspect_note_file_header(&content),
                Ok(HeaderInspection::Note(_))
            ) {
                let components: Vec<OsString> = parent_base
                    .components()
                    .filter_map(|component| match component {
                        Component::Normal(name) => Some(name.to_os_string()),
                        _ => None,
                    })
                    .collect();
                let mut folder = root.to_path_buf();
                for component in components {
                    folder.push(component);
                }
                Ok(folder)
            } else {
                Err(NoteManagementError::InvalidPath {
                    problem: PathProblem::ParentNotNote(parent_base.to_path_buf()),
                })
            }
        }
        Ok(_) => Err(NoteManagementError::InvalidPath {
            problem: PathProblem::ParentInvalid(parent_base.to_path_buf()),
        }),
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            Err(NoteManagementError::SectionNotFound {
                path: parent_base.to_path_buf(),
            })
        }
        Err(source) => Err(io_error(&content, source)),
    }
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
                problem: PathProblem::Symlink(relative.to_path_buf()),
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

#[cfg(test)]
mod tests {
    use super::{
        validate_existing_components, validate_note_relative, validate_page_relative,
        validate_relative_path,
    };
    use crate::notebook::{NoteManagementError, PathProblem};
    use crate::test_support::TempDir;
    use std::path::{Path, PathBuf};

    fn problem(result: Result<(), NoteManagementError>) -> PathProblem {
        match result.expect_err("path is rejected") {
            NoteManagementError::InvalidPath { problem } => problem,
            other => panic!("expected invalid path, got {other:?}"),
        }
    }

    #[test]
    fn validation_reports_typed_path_problems() {
        assert_eq!(
            problem(validate_relative_path(Path::new("/abs"))),
            PathProblem::Absolute(PathBuf::from("/abs"))
        );
        assert_eq!(
            problem(validate_relative_path(Path::new(".hidden"))),
            PathProblem::Hidden(PathBuf::from(".hidden"))
        );
        assert_eq!(
            problem(validate_relative_path(Path::new("../escape"))),
            PathProblem::InvalidComponent(PathBuf::from("../escape"))
        );
        assert_eq!(
            problem(validate_page_relative(Path::new(""))),
            PathProblem::EmptyPage
        );
        assert_eq!(
            problem(validate_note_relative(Path::new(""))),
            PathProblem::NoteMissingFileName(PathBuf::new())
        );
        assert_eq!(
            problem(validate_note_relative(Path::new("note.txt"))),
            PathProblem::NotMarkdown(PathBuf::from("note.txt"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn validation_reports_symlink_problems() {
        let temp = TempDir::new("path-problem-symlink");
        let root = temp.path();
        std::fs::create_dir_all(root.join("real")).expect("create real dir");
        std::os::unix::fs::symlink(root.join("real"), root.join("link")).expect("create symlink");
        assert_eq!(
            problem(validate_existing_components(
                root,
                Path::new("link/file.md")
            )),
            PathProblem::Symlink(PathBuf::from("link/file.md"))
        );
    }

    #[test]
    fn path_problem_display_is_stable_technical_text() {
        assert_eq!(
            PathProblem::EmptyPage.to_string(),
            "page path cannot be empty"
        );
        assert_eq!(
            PathProblem::Hidden(PathBuf::from(".a")).to_string(),
            "hidden path is not allowed: .a"
        );
    }
    #[test]
    fn every_path_problem_variant_has_technical_display_text() {
        let path = PathBuf::from("entry.md");
        let variants = [
            PathProblem::Absolute(path.clone()),
            PathProblem::Hidden(path.clone()),
            PathProblem::InvalidComponent(path.clone()),
            PathProblem::EmptyPage,
            PathProblem::NoteMissingFileName(path.clone()),
            PathProblem::NotMarkdown(path.clone()),
            PathProblem::Symlink(path.clone()),
            PathProblem::ParentNotNote(path.clone()),
            PathProblem::ParentInvalid(path.clone()),
            PathProblem::JournalNotNote(path.clone()),
            PathProblem::JournalNotRegularFile(path.clone()),
            PathProblem::NotRealFolder(path.clone()),
            PathProblem::MissingPageName(path.clone()),
            PathProblem::PageFolderNotDirectory(path.clone()),
            PathProblem::ParentNotRealFolder(path.clone()),
            PathProblem::PageBundleSymlink(path.clone()),
            PathProblem::PageBundleNotDirectory(path.clone()),
            PathProblem::PageContentNotRegularFile(path.clone()),
            PathProblem::DestinationNotRealFolder(path.clone()),
            PathProblem::ResourceSourceNotRegularFile(path.clone()),
            PathProblem::ResourceSourceMissingFileName(path.clone()),
            PathProblem::HiddenResource(path.clone()),
            PathProblem::ResourcePathEmpty,
            PathProblem::ResourceNotRegularFile(path),
            PathProblem::ResourceNameEmpty,
        ];
        for problem in variants {
            assert_ne!(problem.to_string(), "");
        }
    }
}
