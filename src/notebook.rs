//! Notebook scanning and safe note and folder management.
//!
//! A notebook is an ordinary folder whose nested non-hidden subdirectories
//! become sections and whose non-hidden `.md` files become notes; symlinks and
//! other files are ignored. Mutation operations validate relative paths and
//! reject hidden components, symlinks, and escapes from the notebook root.
//! Renames and moves rewrite internal Markdown links in other notes, and
//! deletes return the original bytes so the UI can offer undo.

use std::ffi::{OsStr, OsString};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::links::{LinkRewriteError, rewrite_links};
use crate::note::{Note, NoteError, load_note, write_note_file};

/// A Markdown note discovered while scanning a notebook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NoteEntry {
    /// Display name derived from the file stem.
    pub name: String,
    /// Path relative to the notebook root.
    pub relative_path: PathBuf,
}

/// A folder section within a notebook, including nested sections and notes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    /// Folder display name.
    pub name: String,
    /// Folder path relative to the notebook root.
    pub relative_path: PathBuf,
    /// Nested subsections sorted alphabetically.
    pub sections: Vec<Self>,
    /// Notes directly inside this section sorted alphabetically.
    pub notes: Vec<NoteEntry>,
}

/// Scanned notebook folder with its root-relative tree.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notebook {
    /// Canonical absolute path of the notebook root.
    pub root: PathBuf,
    /// Top-level sections sorted alphabetically.
    pub sections: Vec<Section>,
    /// Notes directly inside the notebook root sorted alphabetically.
    pub notes: Vec<NoteEntry>,
}

/// Errors returned while scanning a notebook folder.
#[derive(Debug)]
pub enum NotebookError {
    /// A directory or entry could not be read during scanning.
    Io {
        /// Path that could not be read.
        path: PathBuf,
        /// Underlying filesystem error.
        source: io::Error,
    },
}

impl fmt::Display for NotebookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io { path, source } => {
                write!(f, "cannot read {}: {source}", path.display())
            }
        }
    }
}

impl std::error::Error for NotebookError {}

/// Result of renaming or moving a note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NoteChange {
    /// Previous relative path, when a rename or move originated from a path.
    pub old_path: Option<PathBuf>,
    /// New relative path of the note.
    pub new_path: PathBuf,
    /// Notes whose internal links could not be rewritten after the change.
    pub rewrite_errors: Vec<LinkRewriteError>,
}

/// Snapshot of a deleted note sufficient for exact undo restoration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedNote {
    /// Relative path from which the note was deleted.
    pub relative_path: PathBuf,
    /// Exact original file bytes.
    pub bytes: Vec<u8>,
}

/// Errors returned by notebook note and folder management operations.
#[derive(Debug, thiserror::Error)]
pub enum NoteManagementError {
    /// A path is syntactically invalid, hidden, a symlink, or escapes the root.
    #[error("invalid path: {reason}")]
    InvalidPath {
        /// Human-readable explanation of why the path was rejected.
        reason: String,
    },
    /// A note or folder already exists at the target path.
    #[error("a note with that name already exists")]
    AlreadyExists,
    /// The requested note does not exist.
    #[error("note not found: {path}")]
    NotFound {
        /// Relative path of the missing note.
        path: PathBuf,
    },
    /// The requested section folder does not exist.
    #[error("section not found: {path}")]
    SectionNotFound {
        /// Relative path of the missing section.
        path: PathBuf,
    },
    /// A note title was empty after trimming whitespace.
    #[error("title cannot be empty")]
    EmptyTitle,
    /// A folder name was empty or contained no usable path segments.
    #[error("name cannot be empty")]
    EmptyName,
    /// A move targeted the folder that already contains the note.
    #[error("note is already in that folder")]
    SameLocation,
    /// A filesystem operation failed.
    #[error("cannot access {path}: {source}")]
    Io {
        /// Path involved in the failed operation.
        path: PathBuf,
        /// Underlying filesystem error.
        #[source]
        source: io::Error,
    },
    /// A note-file operation failed.
    #[error(transparent)]
    Note(#[from] NoteError),
}

impl Section {
    /// Reports whether this section or any descendant contains a note.
    #[must_use]
    pub fn has_notes(&self) -> bool {
        !self.notes.is_empty() || self.sections.iter().any(Self::has_notes)
    }
}

impl Notebook {
    /// Reports whether the notebook root or any section contains a note.
    #[must_use]
    pub fn has_notes(&self) -> bool {
        !self.notes.is_empty() || self.sections.iter().any(Section::has_notes)
    }

    /// Returns all note paths relative to the notebook root in sidebar order.
    #[must_use]
    pub fn note_paths(&self) -> Vec<PathBuf> {
        let mut paths = self
            .notes
            .iter()
            .map(|note| note.relative_path.clone())
            .collect::<Vec<_>>();
        for section in &self.sections {
            section.collect_note_paths(&mut paths);
        }
        paths
    }
}

impl Section {
    /// Appends this section's note paths and recursively appends descendant notes.
    fn collect_note_paths(&self, paths: &mut Vec<PathBuf>) {
        paths.extend(self.notes.iter().map(|note| note.relative_path.clone()));
        for child in &self.sections {
            child.collect_note_paths(paths);
        }
    }
}

/// Scans a notebook root folder and returns its nested sections and notes.
///
/// # Errors
///
/// Returns an error when the root, or any nested non-hidden directory, cannot be read.
pub fn scan_notebook(root: &Path) -> Result<Notebook, NotebookError> {
    let canonical_root = fs::canonicalize(root).map_err(|source| NotebookError::Io {
        path: root.to_path_buf(),
        source,
    })?;
    let mut notebook = Notebook {
        root: canonical_root.clone(),
        sections: Vec::new(),
        notes: Vec::new(),
    };
    scan_directory(
        &canonical_root,
        Path::new(""),
        &mut notebook.sections,
        &mut notebook.notes,
    )?;
    sort_sections(&mut notebook.sections);
    sort_notes(&mut notebook.notes);
    Ok(notebook)
}

/// Recursively scans one directory, collecting sections and `.md` notes.
///
/// Hidden entries and symlinks are skipped so scanning never follows links out
/// of the notebook root. Entry names are converted lossily only for display;
/// actual relative paths keep the original OS strings.
fn scan_directory(
    directory: &Path,
    relative: &Path,
    sections: &mut Vec<Section>,
    notes: &mut Vec<NoteEntry>,
) -> Result<(), NotebookError> {
    let entries = fs::read_dir(directory).map_err(|source| NotebookError::Io {
        path: directory.to_path_buf(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| NotebookError::Io {
            path: directory.to_path_buf(),
            source,
        })?;
        let entry_path = entry.path();
        let file_type = entry.file_type().map_err(|source| NotebookError::Io {
            path: entry_path.clone(),
            source,
        })?;
        let name = entry.file_name();
        if file_type.is_symlink() || is_hidden(&name) {
            continue;
        }
        // Relative paths are built incrementally so every entry knows its
        // notebook-relative location without re-joining parent directories.
        let relative_path = if relative.as_os_str().is_empty() {
            PathBuf::from(&name)
        } else {
            relative.join(&name)
        };
        if file_type.is_dir() {
            let mut section = Section {
                name: name.to_string_lossy().into_owned(),
                relative_path: relative_path.clone(),
                sections: Vec::new(),
                notes: Vec::new(),
            };
            scan_directory(
                &entry_path,
                &relative_path,
                &mut section.sections,
                &mut section.notes,
            )?;
            sort_sections(&mut section.sections);
            sort_notes(&mut section.notes);
            sections.push(section);
        } else if file_type.is_file() && entry_path.extension() == Some(OsStr::new("md")) {
            let stem = entry_path.file_stem().map_or_else(
                || name.to_string_lossy().into_owned(),
                |value| value.to_string_lossy().into_owned(),
            );
            notes.push(NoteEntry {
                name: stem,
                relative_path,
            });
        }
    }
    Ok(())
}

/// Returns whether an entry name begins with a dot and should be ignored.
fn is_hidden(name: &OsStr) -> bool {
    name.to_string_lossy().starts_with('.')
}

/// Sorts sections case-insensitively with a stable case-sensitive tiebreak.
fn sort_sections(sections: &mut [Section]) {
    sections.sort_by(|left, right| {
        compare_entries(
            (&left.name, &left.relative_path),
            (&right.name, &right.relative_path),
        )
    });
}

/// Sorts notes using the same display ordering as sections.
fn sort_notes(notes: &mut [NoteEntry]) {
    notes.sort_by(|left, right| {
        compare_entries(
            (&left.name, &left.relative_path),
            (&right.name, &right.relative_path),
        )
    });
}

/// Orders entries by lowercase name, then exact name, then full relative path.
fn compare_entries(
    (left_name, left_path): (&str, &PathBuf),
    (right_name, right_path): (&str, &PathBuf),
) -> std::cmp::Ordering {
    left_name
        .to_lowercase()
        .cmp(&right_name.to_lowercase())
        .then_with(|| left_name.cmp(right_name))
        .then_with(|| left_path.cmp(right_path))
}

/// Converts a title into a lowercase hyphenated filename slug.
///
/// Non-alphanumeric runs become a single separator between remaining
/// characters. If no alphanumeric characters remain, returns `"note"` so the
/// result is always usable as a non-empty file name.
#[must_use]
pub fn slugify_title(title: &str) -> String {
    let mut slug = String::new();
    let mut pending_separator = false;
    for character in title.to_lowercase().chars() {
        if character.is_alphanumeric() {
            if pending_separator && !slug.is_empty() {
                slug.push('-');
            }
            pending_separator = false;
            slug.push(character);
        } else {
            pending_separator = !slug.is_empty();
        }
    }
    if slug.is_empty() {
        "note".to_owned()
    } else {
        slug
    }
}

/// Splits a title or folder name on `/` and `\` into trimmed non-empty segments.
///
/// Returning borrowed segments lets callers preserve the final segment as the
/// display title while slugifying each segment for the filesystem path.
fn split_name_segments(name: &str) -> Vec<&str> {
    name.split(['/', '\\'])
        .map(str::trim)
        .filter(|segment| !segment.is_empty())
        .collect()
}

/// Creates a new Markdown note in the notebook root or a section folder.
///
/// A title may contain `/` or `\` separators to create nested folders; each folder segment and
/// the final note name are slugified, and the YAML title is the final segment.
///
/// # Errors
///
/// Returns an error when the title is empty, the section is invalid, the target already exists,
/// or the note cannot be written.
pub fn create_note(
    root: &Path,
    section: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
) -> Result<PathBuf, NoteManagementError> {
    if title.trim().is_empty() {
        return Err(NoteManagementError::EmptyTitle);
    }
    let segments = split_name_segments(title);
    let Some((leaf, folders)) = segments.split_last() else {
        return Err(NoteManagementError::EmptyTitle);
    };
    let root = canonical_root(root)?;
    resolve_section_folder(&root, section)?;
    let mut relative = section.to_path_buf();
    for folder in folders {
        relative.push(slugify_title(folder));
    }
    relative.push(format!("{}.md", slugify_title(leaf)));
    create_note_at_path(&root, &relative, leaf, now)
}

/// Creates a new folder in the notebook root or inside a section folder.
///
/// A name may contain `/` or `\` separators to create nested folders; each segment is slugified.
///
/// # Errors
///
/// Returns an error when the name is empty, the section is invalid, the target already exists,
/// or the folder cannot be created.
pub fn create_folder(
    root: &Path,
    section: &Path,
    name: &str,
) -> Result<PathBuf, NoteManagementError> {
    let segments = split_name_segments(name);
    if segments.is_empty() {
        return Err(NoteManagementError::EmptyName);
    }
    let root = canonical_root(root)?;
    let base = resolve_section_folder(&root, section)?;
    let folders: Vec<String> = segments
        .iter()
        .map(|segment| slugify_title(segment))
        .collect();
    let mut relative = section.to_path_buf();
    for folder in &folders {
        relative.push(folder);
    }

    let mut current = base;
    let mut created_dirs = Vec::new();
    for (index, folder) in folders.iter().enumerate() {
        current.push(folder);
        let is_last = index + 1 == folders.len();
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.is_dir() && !metadata.file_type().is_symlink() => {
                if is_last {
                    cleanup_created_dirs(&created_dirs);
                    return Err(NoteManagementError::AlreadyExists);
                }
            }
            Ok(_) => {
                cleanup_created_dirs(&created_dirs);
                return Err(NoteManagementError::InvalidPath {
                    reason: format!("path is not a real folder: {}", relative.display()),
                });
            }
            Err(source) if source.kind() == io::ErrorKind::NotFound => {
                if let Err(source) = fs::create_dir(&current) {
                    cleanup_created_dirs(&created_dirs);
                    return Err(io_error(&current, source));
                }
                created_dirs.push(current.clone());
            }
            Err(source) => {
                cleanup_created_dirs(&created_dirs);
                return Err(io_error(&current, source));
            }
        }
    }
    Ok(relative)
}

/// Renames a note file in place and updates its managed title.
///
/// # Errors
///
/// Returns an error when the title is empty, paths are invalid or missing, the target collides,
/// or the files cannot be read, written, or removed safely.
pub fn rename_note(
    root: &Path,
    note_path: &Path,
    new_title: &str,
    now: DateTime<FixedOffset>,
) -> Result<NoteChange, NoteManagementError> {
    if new_title.trim().is_empty() {
        return Err(NoteManagementError::EmptyTitle);
    }
    let root = canonical_root(root)?;
    let source = resolve_note_path(&root, note_path)?;
    let mut note = load_note(&source)?;
    new_title.clone_into(&mut note.title);

    let parent = note_path.parent().unwrap_or_else(|| Path::new(""));
    let file_name = format!("{}.md", slugify_title(new_title));
    let new_relative = if parent.as_os_str().is_empty() {
        PathBuf::from(&file_name)
    } else {
        parent.join(&file_name)
    };
    let target = root.join(&new_relative);
    if new_relative != note_path {
        ensure_target_free(&target)?;
    }
    write_note_file(&target, &note)?;

    if new_relative != note_path
        && let Err(source_error) = fs::remove_file(&source)
    {
        let _ = fs::remove_file(&target);
        return Err(NoteManagementError::Io {
            path: note_path.to_path_buf(),
            source: source_error,
        });
    }

    let rewrite_errors = rewrite_links(&root, note_path, &new_relative, now);
    Ok(NoteChange {
        old_path: Some(note_path.to_path_buf()),
        new_path: new_relative,
        rewrite_errors,
    })
}

/// Moves a note file to another folder inside the notebook without modifying its bytes.
///
/// # Errors
///
/// Returns an error when paths are invalid or missing, the destination collides or is unchanged,
/// or the file cannot be renamed.
pub fn move_note(
    root: &Path,
    note_path: &Path,
    destination_section: &Path,
    now: DateTime<FixedOffset>,
) -> Result<NoteChange, NoteManagementError> {
    let root = canonical_root(root)?;
    let source = resolve_note_path(&root, note_path)?;
    let destination_dir = resolve_section_folder(&root, destination_section)?;
    let file_name = note_path
        .file_name()
        .ok_or_else(|| NoteManagementError::InvalidPath {
            reason: format!("missing note file name: {}", note_path.display()),
        })?;
    let new_relative = if destination_section.as_os_str().is_empty() {
        PathBuf::from(file_name)
    } else {
        destination_section.join(file_name)
    };
    if new_relative == note_path {
        return Err(NoteManagementError::SameLocation);
    }
    let target = destination_dir.join(file_name);
    ensure_target_free(&target)?;
    fs::rename(&source, &target).map_err(|source| NoteManagementError::Io {
        path: note_path.to_path_buf(),
        source,
    })?;
    let rewrite_errors = rewrite_links(&root, note_path, &new_relative, now);
    Ok(NoteChange {
        old_path: Some(note_path.to_path_buf()),
        new_path: new_relative,
        rewrite_errors,
    })
}

/// Deletes a note and returns the exact bytes needed for undo restoration.
///
/// # Errors
///
/// Returns an error when the path is invalid or missing, or the file cannot be read or removed.
pub fn delete_note(root: &Path, note_path: &Path) -> Result<DeletedNote, NoteManagementError> {
    let root = canonical_root(root)?;
    let source = resolve_note_path(&root, note_path)?;
    let bytes = fs::read(&source).map_err(|source_error| NoteManagementError::Io {
        path: note_path.to_path_buf(),
        source: source_error,
    })?;
    fs::remove_file(&source).map_err(|source_error| NoteManagementError::Io {
        path: note_path.to_path_buf(),
        source: source_error,
    })?;
    Ok(DeletedNote {
        relative_path: note_path.to_path_buf(),
        bytes,
    })
}

/// Creates a new Markdown note at a validated relative path, creating missing parent folders.
///
/// # Errors
///
/// Returns an error when the title or path is invalid, a parent component is not a real folder,
/// the target already exists, or the note cannot be written.
pub fn create_note_at_path(
    root: &Path,
    relative_path: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
) -> Result<PathBuf, NoteManagementError> {
    if title.trim().is_empty() {
        return Err(NoteManagementError::EmptyTitle);
    }
    validate_note_relative(relative_path)?;
    let root = canonical_root(root)?;
    let components: Vec<OsString> = relative_path
        .components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    let Some((file_name, parent_components)) = components.split_last() else {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("note path has no file name: {}", relative_path.display()),
        });
    };

    let mut current = root;
    let mut created_dirs = Vec::new();
    for component in parent_components {
        current.push(component);
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.is_dir() && !metadata.file_type().is_symlink() => {}
            Ok(_) => {
                cleanup_created_dirs(&created_dirs);
                return Err(NoteManagementError::InvalidPath {
                    reason: format!(
                        "parent path is not a real folder: {}",
                        relative_path.display()
                    ),
                });
            }
            Err(source) if source.kind() == io::ErrorKind::NotFound => {
                if let Err(source) = fs::create_dir(&current) {
                    cleanup_created_dirs(&created_dirs);
                    return Err(io_error(&current, source));
                }
                created_dirs.push(current.clone());
            }
            Err(source) => {
                cleanup_created_dirs(&created_dirs);
                return Err(io_error(&current, source));
            }
        }
    }

    let target = current.join(file_name);
    let result = (|| {
        ensure_target_free(&target)?;
        write_new_note(&target, title, now)?;
        Ok(())
    })();
    if let Err(error) = result {
        cleanup_created_dirs(&created_dirs);
        return Err(error);
    }
    Ok(relative_path.to_path_buf())
}

/// Writes a new empty note with managed metadata at an already validated target path.
fn write_new_note(
    target: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
) -> Result<(), NoteManagementError> {
    let note = Note::new(title, "", now);
    write_note_file(target, &note)?;
    Ok(())
}

/// Removes newly created empty parent directories in reverse creation order after a failure.
fn cleanup_created_dirs(created_dirs: &[PathBuf]) {
    for directory in created_dirs.iter().rev() {
        let _ = fs::remove_dir(directory);
    }
}

/// Restores a previously deleted note from its exact bytes if the path is still free.
///
/// # Errors
///
/// Returns an error when the path is invalid or occupied, the parent section is missing,
/// or the file cannot be written atomically.
pub fn restore_deleted_note(
    root: &Path,
    deleted: &DeletedNote,
) -> Result<PathBuf, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_note_relative(&deleted.relative_path)?;
    let parent = deleted
        .relative_path
        .parent()
        .unwrap_or_else(|| Path::new(""));
    let parent_dir = resolve_section_folder(&root, parent)?;
    let file_name =
        deleted
            .relative_path
            .file_name()
            .ok_or_else(|| NoteManagementError::InvalidPath {
                reason: format!(
                    "missing note file name: {}",
                    deleted.relative_path.display()
                ),
            })?;
    let target = parent_dir.join(file_name);
    ensure_target_free(&target)?;
    crate::note::atomic_write(&target, &deleted.bytes)?;
    Ok(deleted.relative_path.clone())
}

/// Canonicalizes the notebook root so later containment checks compare absolute paths.
fn canonical_root(root: &Path) -> Result<PathBuf, NoteManagementError> {
    fs::canonicalize(root).map_err(|source| io_error(root, source))
}

/// Rejects absolute paths, hidden components, `.`, `..`, and rooted or prefixed paths.
fn validate_relative_path(relative: &Path) -> Result<(), NoteManagementError> {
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

/// Validates a relative note path and requires a `.md` file extension.
fn validate_note_relative(note_path: &Path) -> Result<(), NoteManagementError> {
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

/// Distinguishes whether a resolved relative path must end at a folder or a file.
#[derive(Clone, Copy)]
enum PathKind {
    Section,
    Note,
}

/// Validates and resolves an existing section folder inside the canonical root.
fn resolve_section_folder(root: &Path, section: &Path) -> Result<PathBuf, NoteManagementError> {
    validate_relative_path(section)?;
    resolve_existing_path(root, section, PathKind::Section)
}

/// Validates and resolves an existing note file inside the canonical root.
fn resolve_note_path(root: &Path, note_path: &Path) -> Result<PathBuf, NoteManagementError> {
    validate_note_relative(note_path)?;
    resolve_existing_path(root, note_path, PathKind::Note)
}

/// Walks a validated relative path without following symlinks and returns its canonical path.
///
/// Each intermediate component must be a real directory (and the final
/// component a real file for notes), symlinks are rejected with
/// `symlink_metadata`, and the canonical path must remain inside `root`.
fn resolve_existing_path(
    root: &Path,
    relative: &Path,
    kind: PathKind,
) -> Result<PathBuf, NoteManagementError> {
    let mut current = root.to_path_buf();
    let components: Vec<_> = relative.components().collect();
    for (index, component) in components.iter().enumerate() {
        let Component::Normal(name) = component else {
            continue;
        };
        current.push(name);
        let metadata = fs::symlink_metadata(&current).map_err(|source| {
            if source.kind() == io::ErrorKind::NotFound {
                missing_path_error(relative, kind)
            } else {
                io_error(&current, source)
            }
        })?;
        if metadata.file_type().is_symlink() {
            return Err(NoteManagementError::InvalidPath {
                reason: format!("symlink is not allowed: {}", relative.display()),
            });
        }
        let is_last = index + 1 == components.len();
        let expect_file = matches!(kind, PathKind::Note) && is_last;
        let valid = if expect_file {
            metadata.is_file()
        } else {
            metadata.is_dir()
        };
        if !valid {
            return Err(missing_path_error(relative, kind));
        }
    }
    let canonical = fs::canonicalize(&current).map_err(|source| {
        if source.kind() == io::ErrorKind::NotFound {
            missing_path_error(relative, kind)
        } else {
            io_error(&current, source)
        }
    })?;
    if !canonical.starts_with(root) {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("path escapes the notebook: {}", relative.display()),
        });
    }
    Ok(canonical)
}

/// Builds the missing-path error appropriate to the expected path kind.
fn missing_path_error(relative_path: &Path, kind: PathKind) -> NoteManagementError {
    match kind {
        PathKind::Section => NoteManagementError::SectionNotFound {
            path: relative_path.to_path_buf(),
        },
        PathKind::Note => NoteManagementError::NotFound {
            path: relative_path.to_path_buf(),
        },
    }
}

/// Wraps an IO error with the path that caused it.
fn io_error(path: &Path, source: io::Error) -> NoteManagementError {
    NoteManagementError::Io {
        path: path.to_path_buf(),
        source,
    }
}

/// Fails with [`NoteManagementError::AlreadyExists`] when any directory entry occupies `target`.
///
/// Uses `symlink_metadata` so dangling symlinks also count as occupied.
fn ensure_target_free(target: &Path) -> Result<(), NoteManagementError> {
    match fs::symlink_metadata(target) {
        Ok(_) => Err(NoteManagementError::AlreadyExists),
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(io_error(target, source)),
    }
}

#[cfg(test)]
mod tests {
    use super::{NotebookError, scan_notebook};
    use crate::test_support::TempDir;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::fs::symlink;
    use std::path::{Path, PathBuf};

    fn note(name: &str, relative: &str) -> (String, PathBuf) {
        (name.to_owned(), PathBuf::from(relative))
    }

    fn pairs(notes: &[super::NoteEntry]) -> Vec<(String, PathBuf)> {
        notes
            .iter()
            .map(|entry| (entry.name.clone(), entry.relative_path.clone()))
            .collect()
    }

    #[test]
    fn existing_folder_opens_with_nested_sections_and_notes() {
        let temp = TempDir::new("nested");
        temp.write("Root.md", "# Root");
        temp.write("Projects/Plan.md", "# Plan");
        temp.write("Projects/2026/Q1.md", "# Q1");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(notebook.root, fs::canonicalize(temp.path()).unwrap());
        assert_eq!(pairs(&notebook.notes), vec![note("Root", "Root.md")]);
        assert_eq!(notebook.sections.len(), 1);
        let projects = &notebook.sections[0];
        assert_eq!(projects.name, "Projects");
        assert_eq!(projects.relative_path, PathBuf::from("Projects"));
        assert_eq!(
            pairs(&projects.notes),
            vec![note("Plan", "Projects/Plan.md")]
        );
        assert_eq!(projects.sections.len(), 1);
        let year = &projects.sections[0];
        assert_eq!(year.name, "2026");
        assert_eq!(year.relative_path, PathBuf::from("Projects/2026"));
        assert_eq!(pairs(&year.notes), vec![note("Q1", "Projects/2026/Q1.md")]);
    }

    #[test]
    fn other_entries_hidden_files_and_symlinks_are_ignored() {
        let temp = TempDir::new("ignore");
        temp.write("Visible.md", "note");
        temp.write("notes.txt", "ignored");
        temp.write(".hidden.md", "ignored");
        temp.write(".hidden/Secret.md", "ignored");
        temp.write("Assets/Logo.png", "ignored");
        let external = TempDir::new("external");
        external.write("Outside.md", "outside");
        symlink(
            external.path().join("Outside.md"),
            temp.path().join("Linked.md"),
        )
        .unwrap();
        symlink(external.path(), temp.path().join("LinkedFolder")).unwrap();

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(pairs(&notebook.notes), vec![note("Visible", "Visible.md")]);
        assert_eq!(notebook.sections.len(), 1);
        assert_eq!(notebook.sections[0].name, "Assets");
        assert_eq!(notebook.sections[0].notes, Vec::<super::NoteEntry>::new());
        assert_eq!(notebook.sections[0].sections, Vec::<super::Section>::new());
    }

    #[test]
    fn folders_precede_notes_and_groups_sort_case_insensitively() {
        let temp = TempDir::new("order");
        temp.write("beta.md", "b");
        temp.write("Alpha.md", "a");
        temp.write("zebra/Note.md", "z");
        temp.write("Apple/Note.md", "a");
        temp.write("beta/Note.md", "b");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        let section_names: Vec<&str> = notebook
            .sections
            .iter()
            .map(|section| section.name.as_str())
            .collect();
        assert_eq!(section_names, vec!["Apple", "beta", "zebra"]);
        assert_eq!(
            pairs(&notebook.notes),
            vec![note("Alpha", "Alpha.md"), note("beta", "beta.md")]
        );
    }

    #[test]
    fn empty_notebook_has_no_notes_or_sections() {
        let temp = TempDir::new("empty");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(!notebook.has_notes());
        assert_eq!(notebook.sections, Vec::<super::Section>::new());
        assert_eq!(notebook.notes, Vec::<super::NoteEntry>::new());
    }

    #[test]
    fn notebook_with_only_folders_has_no_notes() {
        let temp = TempDir::new("folders-only");
        temp.mkdir("Empty");
        temp.write("Other/readme.txt", "not a note");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(!notebook.has_notes());
        assert_eq!(notebook.sections.len(), 2);
    }

    #[test]
    fn nested_notes_make_notebook_non_empty() {
        let temp = TempDir::new("has-notes");
        temp.write("Projects/Plan.md", "note");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(notebook.has_notes());
    }

    #[test]
    fn missing_root_is_an_error() {
        let temp = TempDir::new("missing");
        let missing = temp.path().join("does-not-exist");
        let error = scan_notebook(&missing).expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn unreadable_root_is_an_error() {
        let temp = TempDir::new("unreadable-root");
        let root = temp.path().join("locked");
        fs::create_dir(&root).unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o000)).unwrap();
        let result = scan_notebook(&root);
        fs::set_permissions(&root, fs::Permissions::from_mode(0o755)).unwrap();
        let error = result.expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn unreadable_nested_directory_is_an_error() {
        let temp = TempDir::new("unreadable-nested");
        let nested = temp.path().join("locked");
        fs::create_dir(&nested).unwrap();
        fs::set_permissions(&nested, fs::Permissions::from_mode(0o000)).unwrap();
        let result = scan_notebook(temp.path());
        fs::set_permissions(&nested, fs::Permissions::from_mode(0o755)).unwrap();
        let error = result.expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn display_error_mentions_path() {
        let error = NotebookError::Io {
            path: PathBuf::from("/tmp/example"),
            source: std::io::Error::new(std::io::ErrorKind::NotFound, "missing"),
        };
        assert!(error.to_string().contains("/tmp/example"));
        let _: &dyn std::error::Error = &error;
    }

    use super::{
        DeletedNote, NoteManagementError, create_folder, create_note, delete_note, move_note,
        rename_note, restore_deleted_note, slugify_title,
    };
    use crate::note::load_note;
    use chrono::{DateTime, FixedOffset};
    use serde_yaml_ng::Value;

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    fn write_managed_note(temp: &TempDir, relative: &str, title: &str, body: &str) {
        temp.write(
            relative,
            &format!(
                "---\ntitle: {title}\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\nauthor:\n  name: Ada\n---\n{body}"
            ),
        );
    }

    #[test]
    fn slugify_title_matches_contract() {
        assert_eq!(slugify_title("My First Note!"), "my-first-note");
        assert_eq!(slugify_title("  Hello,  World  "), "hello-world");
        assert_eq!(slugify_title("Café / Déjà Vu"), "café-déjà-vu");
        assert_eq!(slugify_title("a---b"), "a-b");
        assert_eq!(slugify_title("!!!"), "note");
        assert_eq!(slugify_title("../.."), "note");
        assert_eq!(slugify_title("A/B\\C"), "a-b-c");
    }

    #[test]
    fn create_note_in_root_writes_managed_front_matter_and_returns_path() {
        let temp = TempDir::new("manage-create-root");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let changed = create_note(temp.path(), Path::new(""), "My First Note!", now)
            .expect("create succeeds");
        assert_eq!(changed, PathBuf::from("my-first-note.md"));
        let loaded = load_note(&temp.path().join(&changed)).expect("load created note");
        assert_eq!(loaded.title, "My First Note!");
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert_eq!(loaded.body, "");
    }

    #[test]
    fn create_note_in_section_writes_inside_section_folder() {
        let temp = TempDir::new("manage-create-section");
        temp.mkdir("Projects/2026");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let changed = create_note(temp.path(), Path::new("Projects/2026"), "Plan", now)
            .expect("create succeeds");
        assert_eq!(changed, PathBuf::from("Projects/2026/plan.md"));
        assert!(temp.path().join(&changed).exists());
    }

    #[test]
    fn create_note_with_slashes_creates_nested_folders_and_uses_leaf_title() {
        let temp = TempDir::new("manage-create-nested");
        temp.mkdir("Projects");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let changed = create_note(
            temp.path(),
            Path::new("Projects"),
            "Areas/Home/My Plan",
            now,
        )
        .expect("create succeeds");
        assert_eq!(changed, PathBuf::from("Projects/areas/home/my-plan.md"));
        assert!(temp.path().join(&changed).exists());
        let loaded = load_note(&temp.path().join(&changed)).expect("load created note");
        assert_eq!(loaded.title, "My Plan");
    }

    #[test]
    fn create_note_with_slashes_rejects_collisions_and_blocked_parents() {
        let temp = TempDir::new("manage-create-nested-errors");
        temp.write("blocked", "keep");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "blocked/Note", now)
                .expect_err("blocked parent"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert_eq!(
            fs::read_to_string(temp.path().join("blocked")).unwrap(),
            "keep"
        );
        temp.mkdir("existing");
        assert_eq!(
            create_note(temp.path(), Path::new(""), "existing/Note", now).expect("create"),
            PathBuf::from("existing/note.md")
        );
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "existing/Note", now).expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
    }

    #[test]
    fn create_folder_creates_nested_folders_and_rejects_collisions() {
        let temp = TempDir::new("manage-create-folder");
        temp.mkdir("Projects");
        let created = create_folder(temp.path(), Path::new("Projects"), "Areas/Home")
            .expect("folder created");
        assert_eq!(created, PathBuf::from("Projects/areas/home"));
        assert!(temp.path().join(&created).is_dir());
        assert!(matches!(
            create_folder(temp.path(), Path::new("Projects"), "Areas/Home").expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(matches!(
            create_folder(temp.path(), Path::new("Projects"), "  /  ").expect_err("empty name"),
            NoteManagementError::EmptyName
        ));
    }

    #[test]
    fn create_folder_cleans_up_created_prefix_when_creation_fails() {
        let temp = TempDir::new("manage-create-folder-cleanup");
        let long_component = "a".repeat(300);
        let error = create_folder(
            temp.path(),
            Path::new(""),
            &format!("Parent/{long_component}"),
        )
        .expect_err("creation fails");
        assert!(matches!(error, NoteManagementError::Io { .. }));
        assert!(!temp.path().join("parent").exists());
    }

    #[test]
    fn create_note_rejects_collision_and_preserves_existing_file() {
        let temp = TempDir::new("manage-create-collision");
        temp.write("existing.md", "keep me");
        let directory_before = fs::read(temp.path().join("existing.md")).unwrap();
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let error = create_note(temp.path(), Path::new(""), "Existing", now)
            .expect_err("collision rejected");
        assert!(matches!(error, NoteManagementError::AlreadyExists));
        assert_eq!(
            fs::read(temp.path().join("existing.md")).unwrap(),
            directory_before
        );
    }

    #[test]
    fn create_note_rejects_empty_title_and_invalid_sections() {
        let temp = TempDir::new("manage-create-invalid");
        temp.mkdir(".hidden");
        let external = TempDir::new("manage-create-external");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "   ", now).expect_err("empty title"),
            NoteManagementError::EmptyTitle
        ));
        assert!(matches!(
            create_note(temp.path(), Path::new(".hidden"), "Note", now).expect_err("hidden"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert!(matches!(
            create_note(temp.path(), Path::new("../outside"), "Note", now).expect_err("escape"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert!(matches!(
            create_note(temp.path(), Path::new("Missing"), "Note", now).expect_err("missing"),
            NoteManagementError::SectionNotFound { .. }
        ));
        symlink(external.path(), temp.path().join("linked")).unwrap();
        assert!(matches!(
            create_note(temp.path(), Path::new("linked"), "Note", now).expect_err("symlink"),
            NoteManagementError::InvalidPath { .. }
        ));
    }

    #[test]
    fn rename_note_renames_file_updates_title_and_preserves_body_and_metadata() {
        let temp = TempDir::new("manage-rename");
        write_managed_note(&temp, "old.md", "Old", "Body text");
        let changed = rename_note(
            temp.path(),
            Path::new("old.md"),
            "New Title!",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("rename succeeds");
        assert_eq!(
            changed,
            super::NoteChange {
                old_path: Some(PathBuf::from("old.md")),
                new_path: PathBuf::from("new-title.md"),
                rewrite_errors: Vec::new(),
            }
        );
        assert!(!temp.path().join("old.md").exists());
        let loaded = load_note(&temp.path().join("new-title.md")).expect("load renamed");
        assert_eq!(loaded.title, "New Title!");
        assert_eq!(loaded.body, "Body text");
        assert_eq!(loaded.created, timestamp("2026-01-01T00:00:00+00:00"));
        assert_eq!(loaded.updated, timestamp("2026-01-02T00:00:00+00:00"));
        let expected: Value =
            serde_yaml_ng::from_str("tags: [work]\nauthor:\n  name: Ada\n").unwrap();
        assert_eq!(loaded.metadata.get("tags"), expected.get("tags"));
        assert_eq!(loaded.metadata.get("author"), expected.get("author"));
    }

    #[test]
    fn rename_note_to_same_slug_updates_file_in_place() {
        let temp = TempDir::new("manage-rename-same");
        write_managed_note(&temp, "same.md", "Same", "Body");
        let changed = rename_note(
            temp.path(),
            Path::new("same.md"),
            "Same!",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("rename succeeds");
        assert_eq!(changed.new_path, PathBuf::from("same.md"));
        assert_eq!(changed.old_path, Some(PathBuf::from("same.md")));
        let loaded = load_note(&temp.path().join("same.md")).unwrap();
        assert_eq!(loaded.title, "Same!");
        assert_eq!(loaded.body, "Body");
    }

    #[test]
    fn rename_note_rejects_collision_and_leaves_both_files() {
        let temp = TempDir::new("manage-rename-collision");
        write_managed_note(&temp, "old.md", "Old", "Old body");
        write_managed_note(&temp, "taken.md", "Taken", "Taken body");
        let error = rename_note(
            temp.path(),
            Path::new("old.md"),
            "Taken",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("collision rejected");
        assert!(matches!(error, NoteManagementError::AlreadyExists));
        assert_eq!(load_note(&temp.path().join("old.md")).unwrap().title, "Old");
        assert_eq!(
            load_note(&temp.path().join("taken.md")).unwrap().title,
            "Taken"
        );
    }

    #[test]
    fn move_note_moves_file_between_folders_preserving_bytes() {
        let temp = TempDir::new("manage-move");
        temp.mkdir("Projects");
        temp.mkdir("Archive");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Body bytes");
        let before = fs::read(temp.path().join("Projects/Plan.md")).unwrap();
        let changed = move_note(
            temp.path(),
            Path::new("Projects/Plan.md"),
            Path::new("Archive"),
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("move succeeds");
        assert_eq!(
            changed,
            super::NoteChange {
                old_path: Some(PathBuf::from("Projects/Plan.md")),
                new_path: PathBuf::from("Archive/Plan.md"),
                rewrite_errors: Vec::new(),
            }
        );
        assert!(!temp.path().join("Projects/Plan.md").exists());
        assert_eq!(
            fs::read(temp.path().join("Archive/Plan.md")).unwrap(),
            before
        );
    }

    #[test]
    fn move_note_to_root_and_reject_collision_and_same_location() {
        let temp = TempDir::new("manage-move-errors");
        temp.mkdir("Folder");
        write_managed_note(&temp, "Folder/One.md", "One", "One");
        write_managed_note(&temp, "One.md", "Existing", "Existing");
        assert!(matches!(
            move_note(
                temp.path(),
                Path::new("Folder/One.md"),
                Path::new(""),
                timestamp("2026-12-14T12:00:00+00:00"),
            )
            .expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(matches!(
            move_note(
                temp.path(),
                Path::new("Folder/One.md"),
                Path::new("Folder"),
                timestamp("2026-12-14T12:00:00+00:00"),
            )
            .expect_err("same folder"),
            NoteManagementError::SameLocation
        ));
        temp.write("Folder/Two.md", "two");
        let changed = move_note(
            temp.path(),
            Path::new("Folder/Two.md"),
            Path::new(""),
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("move to root");
        assert_eq!(changed.new_path, PathBuf::from("Two.md"));
    }

    #[test]
    fn delete_note_returns_snapshot_and_remove_file() {
        let temp = TempDir::new("manage-delete");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Body");
        let bytes_before = fs::read(temp.path().join("Projects/Plan.md")).unwrap();
        let deleted =
            delete_note(temp.path(), Path::new("Projects/Plan.md")).expect("delete succeeds");
        assert_eq!(deleted.relative_path, PathBuf::from("Projects/Plan.md"));
        assert_eq!(deleted.bytes, bytes_before);
        assert!(!temp.path().join("Projects/Plan.md").exists());
    }

    #[test]
    fn restore_deleted_note_restores_exact_bytes_and_rejects_conflict() {
        let temp = TempDir::new("manage-restore");
        write_managed_note(&temp, "note.md", "Note", "Original");
        let bytes_before = fs::read(temp.path().join("note.md")).unwrap();
        let deleted = delete_note(temp.path(), Path::new("note.md")).expect("delete");
        let restored = restore_deleted_note(temp.path(), &deleted).expect("restore");
        assert_eq!(restored, PathBuf::from("note.md"));
        assert_eq!(fs::read(temp.path().join("note.md")).unwrap(), bytes_before);

        let deleted_again = delete_note(temp.path(), Path::new("note.md")).expect("delete again");
        temp.write("note.md", "new content");
        let error = restore_deleted_note(temp.path(), &deleted_again).expect_err("conflict");
        assert!(matches!(error, NoteManagementError::AlreadyExists));
        assert_eq!(
            fs::read_to_string(temp.path().join("note.md")).unwrap(),
            "new content"
        );
    }

    #[test]
    fn restore_and_mutations_reject_paths_outside_root_and_missing_notes() {
        let temp = TempDir::new("manage-path-security");
        temp.write("note.md", "content");
        let snapshot = DeletedNote {
            relative_path: PathBuf::from("../evil.md"),
            bytes: b"evil".to_vec(),
        };
        assert!(matches!(
            restore_deleted_note(temp.path(), &snapshot).expect_err("unsafe path"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert!(matches!(
            delete_note(temp.path(), Path::new("../outside.md")).expect_err("unsafe delete"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert!(matches!(
            rename_note(
                temp.path(),
                Path::new("missing.md"),
                "Title",
                timestamp("2026-12-14T12:00:00+00:00"),
            )
            .expect_err("missing"),
            NoteManagementError::NotFound { .. }
        ));
    }

    #[test]
    fn rename_and_move_preserve_nested_metadata_and_unicode_slug() {
        let temp = TempDir::new("manage-unicode");
        temp.mkdir("Folder");
        write_managed_note(&temp, "Folder/old.md", "Old", "Body");
        let changed = rename_note(
            temp.path(),
            Path::new("Folder/old.md"),
            "Café Déjà",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("rename succeeds");
        assert_eq!(changed.new_path, PathBuf::from("Folder/café-déjà.md"));
        let loaded = load_note(&temp.path().join("Folder/café-déjà.md")).unwrap();
        assert_eq!(loaded.title, "Café Déjà");
        assert_eq!(loaded.body, "Body");
    }

    #[test]
    fn rename_note_rewrites_referencing_links_and_reports_failures() {
        let temp = TempDir::new("manage-rename-links");
        temp.mkdir("locked");
        write_managed_note(&temp, "b.md", "B", "Body");
        temp.write("a.md", "See [B](b.md)");
        temp.write("locked/ref.md", "[B](../b.md)");
        let locked = temp.path().join("locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let change =
            rename_note(temp.path(), Path::new("b.md"), "Beta", now).expect("rename succeeds");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(change.new_path, PathBuf::from("beta.md"));
        assert_eq!(change.rewrite_errors.len(), 1);
        assert_eq!(
            change.rewrite_errors[0].note_path,
            PathBuf::from("locked/ref.md")
        );
        let a = load_note(&temp.path().join("a.md")).unwrap();
        assert_eq!(a.body, "See [B](beta.md)");
        assert_eq!(a.updated, now);
        assert_eq!(
            load_note(&temp.path().join("locked/ref.md")).unwrap().body,
            "[B](../b.md)"
        );
    }

    #[test]
    fn move_note_rewrites_referencing_links_from_nested_notes() {
        let temp = TempDir::new("manage-move-links");
        temp.mkdir("notes");
        temp.mkdir("archive");
        write_managed_note(&temp, "b.md", "B", "Body");
        temp.write("notes/c.md", "See [B](../b.md)");
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let change = move_note(temp.path(), Path::new("b.md"), Path::new("archive"), now)
            .expect("move succeeds");
        assert_eq!(change.new_path, PathBuf::from("archive/b.md"));
        assert_eq!(change.rewrite_errors, Vec::new());
        let c = load_note(&temp.path().join("notes/c.md")).unwrap();
        assert_eq!(c.body, "See [B](../archive/b.md)");
        assert_eq!(c.updated, now);
    }

    #[test]
    fn create_note_at_path_creates_nested_folders_and_managed_front_matter() {
        let temp = TempDir::new("manage-create-path");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let created = super::create_note_at_path(
            temp.path(),
            Path::new("Journal/2026/12/2026-12-14.md"),
            "2026-12-14",
            now,
        )
        .expect("create succeeds");
        assert_eq!(created, PathBuf::from("Journal/2026/12/2026-12-14.md"));
        let loaded = load_note(&temp.path().join(&created)).expect("load created");
        assert_eq!(loaded.title, "2026-12-14");
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert_eq!(loaded.body, "");
        assert!(temp.path().join("Journal/2026/12").is_dir());
    }

    #[test]
    fn create_note_at_path_rejects_invalid_paths_and_collisions() {
        let temp = TempDir::new("manage-create-path-errors");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        temp.write("existing.md", "keep");
        for path in [
            Path::new("../escape.md"),
            Path::new("/absolute/note.md"),
            Path::new(".hidden/note.md"),
            Path::new("notes.txt"),
        ] {
            assert!(matches!(
                super::create_note_at_path(temp.path(), path, "Title", now)
                    .expect_err("invalid path"),
                NoteManagementError::InvalidPath { .. }
            ));
        }
        assert!(matches!(
            super::create_note_at_path(temp.path(), Path::new("existing.md"), "Title", now)
                .expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(matches!(
            super::create_note_at_path(temp.path(), Path::new("note.md"), "  ", now)
                .expect_err("empty title"),
            NoteManagementError::EmptyTitle
        ));
    }

    #[test]
    fn create_note_at_path_cleans_up_folders_when_creation_fails() {
        let temp = TempDir::new("manage-create-path-cleanup");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let long_component = "a".repeat(300);
        let relative = PathBuf::from(format!("Journal/{long_component}/note.md"));
        let error = super::create_note_at_path(temp.path(), &relative, "Note", now)
            .expect_err("creation fails");
        assert!(matches!(error, NoteManagementError::Io { .. }));
        assert!(!temp.path().join("Journal").exists());
    }

    #[test]
    fn create_note_at_path_rejects_blocked_parent_and_preserves_file() {
        let temp = TempDir::new("manage-create-path-blocked");
        temp.write("Journal", "blocking file");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let error = super::create_note_at_path(
            temp.path(),
            Path::new("Journal/2026/12/2026-12-14.md"),
            "2026-12-14",
            now,
        )
        .expect_err("blocked path");
        assert!(matches!(error, NoteManagementError::InvalidPath { .. }));
        assert_eq!(
            fs::read_to_string(temp.path().join("Journal")).unwrap(),
            "blocking file"
        );
        assert!(!temp.path().join("Journal/2026").exists());
    }
}
