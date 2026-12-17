//! Page, folder, and note mutation operations for notebooks.
//!
//! Provides creation, rename, move, delete, and undo restoration while
//! validating paths and keeping page subtrees and internal links consistent.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, FixedOffset};

use crate::document::note::{
    HeaderInspection, Note, inspect_note_file_header, load_note, write_note_file,
};
use crate::notebook::links::rewrite_links_with_ignored;

use super::paths::{
    canonical_root, ensure_target_free, io_error, resolve_existing_folder,
    resolve_parent_page_folder, validate_existing_components, validate_note_relative,
    validate_page_relative, validate_relative_path,
};
use super::{
    DeletedFile, DeletedPage, NoteManagementError, PageChange, join_relative, next_unnamed_base,
    page_base_from_content, page_content_path, page_display_title, page_is_within, slugify_title,
    split_name_segments,
};

/// Creates a new page content file in the notebook root or inside a parent page.
///
/// A title may contain `/` or `\` separators to create nested page folders;
/// each folder segment and the final note name are slugified, and the YAML
/// title is the final segment. The new note body starts with a level-one
/// heading containing the visible page title.
///
/// # Errors
///
/// Returns an error when the title is empty, the parent page is invalid, a page already exists
/// at the target, or the note cannot be written.
pub fn create_note(
    root: &Path,
    parent_base: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
) -> Result<PathBuf, NoteManagementError> {
    create_note_with_template(root, parent_base, title, now, None)
}

/// Creates a new page like [`create_note`] and appends an optional template body.
///
/// When `template_body` is present and not blank, it follows the automatic
/// level-one title heading after one blank line. An absent or blank body keeps
/// the heading-only default.
///
/// # Errors
///
/// Returns the same errors as [`create_note`].
pub fn create_note_with_template(
    root: &Path,
    parent_base: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
    template_body: Option<&str>,
) -> Result<PathBuf, NoteManagementError> {
    if title.trim().is_empty() {
        return Err(NoteManagementError::EmptyTitle);
    }
    let segments = split_name_segments(title);
    let Some((leaf, folders)) = segments.split_last() else {
        return Err(NoteManagementError::EmptyTitle);
    };
    let root = canonical_root(root)?;
    resolve_parent_page_folder(&root, parent_base)?;
    let mut base = parent_base.to_path_buf();
    for folder in folders {
        base.push(slugify_title(folder));
    }
    base.push(slugify_title(leaf));
    let relative_content = page_content_path(&base);
    create_note_at_path_with_template(&root, &relative_content, leaf, now, template_body)
}

/// Creates and returns the content path of the next untitled page in a parent.
///
/// The page uses the lowest free `unnamed-page-N` base in `parent_base` and is
/// written immediately with an empty title, managed timestamps, and a leading
/// body heading using the visible placeholder title.
///
/// # Errors
///
/// Returns an error when the parent page is invalid, no free base can be
/// checked, or the note cannot be written.
pub fn create_untitled_note(
    root: &Path,
    parent_base: &Path,
    now: DateTime<FixedOffset>,
) -> Result<PathBuf, NoteManagementError> {
    create_untitled_note_with_template(root, parent_base, now, None)
}

/// Creates an untitled page like [`create_untitled_note`] with an optional template body.
///
/// # Errors
///
/// Returns the same errors as [`create_untitled_note`].
pub fn create_untitled_note_with_template(
    root: &Path,
    parent_base: &Path,
    now: DateTime<FixedOffset>,
    template_body: Option<&str>,
) -> Result<PathBuf, NoteManagementError> {
    let root = canonical_root(root)?;
    resolve_parent_page_folder(&root, parent_base)?;
    let base = next_unnamed_base(&root, parent_base, None)?;
    let relative_content = page_content_path(&base);
    create_note_at_path_with_template(&root, &relative_content, "", now, template_body)
}

/// Creates a new directory-backed implicit page in the root or inside a parent page.
///
/// A name may contain `/` or `\` separators to create nested folders; each segment is slugified.
///
/// # Errors
///
/// Returns an error when the name is empty, the parent page is invalid, a page already exists
/// at the target, or the folder cannot be created.
pub fn create_folder(
    root: &Path,
    parent_base: &Path,
    name: &str,
) -> Result<PathBuf, NoteManagementError> {
    let segments = split_name_segments(name);
    if segments.is_empty() {
        return Err(NoteManagementError::EmptyName);
    }
    let root = canonical_root(root)?;
    resolve_parent_page_folder(&root, parent_base)?;
    let mut relative = parent_base.to_path_buf();
    for segment in segments {
        relative.push(slugify_title(segment));
    }
    validate_relative_path(&relative)?;

    let mut current = root.clone();
    let mut created_dirs = Vec::new();
    let components: Vec<OsString> = relative
        .components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    for (index, component) in components.iter().enumerate() {
        current.push(component);
        let is_last = index + 1 == components.len();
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
                if is_last {
                    let sibling_content = root.join(page_content_path(&relative));
                    if fs::symlink_metadata(&sibling_content).is_ok() {
                        cleanup_created_dirs(&created_dirs);
                        return Err(NoteManagementError::AlreadyExists);
                    }
                }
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

/// Renames a page and its subpage folder in place, updating its managed title.
///
/// An empty `new_title` clears the title and renames the page to the lowest
/// free `unnamed-page-N` base in its current parent.
///
/// # Errors
///
/// Returns an error when the page is missing or invalid, the target collides,
/// or the files cannot be read, written, or moved safely.
pub fn rename_page(
    root: &Path,
    page_base: &Path,
    new_title: &str,
    now: DateTime<FixedOffset>,
) -> Result<PageChange, NoteManagementError> {
    rename_page_with_ignored(root, page_base, new_title, now, &[])
}

/// Renames a page while excluding configured ignored folders from link rewriting.
///
/// Behaves like [`rename_page`] but passes `ignored_folders` to the shared
/// rewrite engine so notes inside ignored folders remain untouched on disk.
///
/// # Errors
///
/// Returns the same errors as [`rename_page`].
pub fn rename_page_with_ignored(
    root: &Path,
    page_base: &Path,
    new_title: &str,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
) -> Result<PageChange, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    let (content_path, _) = page_items(&root, page_base)?;
    let has_content = content_path.is_some();
    let parent = page_base.parent().unwrap_or_else(|| Path::new(""));
    let new_base = if new_title.trim().is_empty() {
        next_unnamed_base(&root, parent, Some(page_base))?
    } else {
        join_relative(parent, OsStr::new(&slugify_title(new_title)))
    };

    if new_base == page_base {
        if let Some(content) = &content_path {
            let mut note = load_note(content)?;
            if new_title.trim().is_empty() {
                note.title.clear();
            } else {
                new_title.clone_into(&mut note.title);
            }
            note.updated = now;
            write_note_file(content, &note)?;
        }
        return Ok(PageChange {
            old_base: page_base.to_path_buf(),
            new_base,
            rewrite_errors: Vec::new(),
        });
    }

    let new_content_rel = page_content_path(&new_base);
    ensure_target_free(&root.join(&new_content_rel))?;
    ensure_target_free(&root.join(&new_base))?;
    let updated_note = match &content_path {
        Some(content) => {
            let mut note = load_note(content)?;
            if new_title.trim().is_empty() {
                note.title.clear();
            } else {
                new_title.clone_into(&mut note.title);
            }
            note.updated = now;
            Some(note)
        }
        None => None,
    };
    relocate_page_items(
        &root,
        page_base,
        &new_base,
        updated_note.as_ref(),
        has_content,
    )?;
    let rewrite_errors =
        rewrite_links_with_ignored(&root, page_base, &new_base, now, ignored_folders);
    Ok(PageChange {
        old_base: page_base.to_path_buf(),
        new_base,
        rewrite_errors,
    })
}

/// Moves a page and its subpage folder under another page or the notebook root.
///
/// # Errors
///
/// Returns an error when the page is missing or invalid, the destination is a descendant,
/// the target collides or is unchanged, or the files cannot be moved safely.
pub fn move_page(
    root: &Path,
    page_base: &Path,
    destination_parent: &Path,
    now: DateTime<FixedOffset>,
) -> Result<PageChange, NoteManagementError> {
    move_page_with_ignored(root, page_base, destination_parent, now, &[])
}

/// Moves a page while excluding configured ignored folders from link rewriting.
///
/// Behaves like [`move_page`] but omits notes inside `ignored_folders` from
/// the rewrite scan so ignored files remain untouched on disk.
///
/// # Errors
///
/// Returns the same errors as [`move_page`].
pub fn move_page_with_ignored(
    root: &Path,
    page_base: &Path,
    destination_parent: &Path,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
) -> Result<PageChange, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    let (content_path, _) = page_items(&root, page_base)?;
    let has_content = content_path.is_some();
    resolve_parent_page_folder(&root, destination_parent)?;
    let file_name = page_base
        .file_name()
        .ok_or_else(|| NoteManagementError::InvalidPath {
            reason: format!("missing page name: {}", page_base.display()),
        })?;
    let new_base = join_relative(destination_parent, file_name);
    if new_base == page_base {
        return Err(NoteManagementError::SameLocation);
    }
    if page_is_within(destination_parent, page_base) {
        return Err(NoteManagementError::MoveIntoDescendant);
    }
    let new_content_rel = page_content_path(&new_base);
    ensure_target_free(&root.join(&new_content_rel))?;
    ensure_target_free(&root.join(&new_base))?;

    let created_destination = ensure_page_folder(&root, destination_parent)?;
    if let Err(error) = relocate_page_items(&root, page_base, &new_base, None, has_content) {
        if let Some(directory) = created_destination {
            let _ = fs::remove_dir(directory);
        }
        return Err(error);
    }
    let rewrite_errors =
        rewrite_links_with_ignored(&root, page_base, &new_base, now, ignored_folders);
    Ok(PageChange {
        old_base: page_base.to_path_buf(),
        new_base,
        rewrite_errors,
    })
}

/// Deletes a page subtree and returns the exact snapshot needed for undo restoration.
///
/// # Errors
///
/// Returns an error when the page is missing or invalid, the subtree contains an unsupported
/// entry, or files cannot be read or removed.
pub fn delete_page(root: &Path, page_base: &Path) -> Result<DeletedPage, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    let content_full = root.join(page_content_path(page_base));
    let folder_full = root.join(page_base);
    let content_bytes = match page_content_file(&root, page_base)? {
        Some(content_full) => {
            Some(fs::read(&content_full).map_err(|source| io_error(&content_full, source))?)
        }
        None => None,
    };
    let mut directories = Vec::new();
    let mut files = Vec::new();
    let folder_exists = match fs::symlink_metadata(&folder_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!("page folder is not a directory: {}", page_base.display()),
            });
        }
        Ok(_) => {
            snapshot_directory(&root, page_base, &mut directories, &mut files)?;
            true
        }
        Err(source) if source.kind() == io::ErrorKind::NotFound => false,
        Err(source) => return Err(io_error(&folder_full, source)),
    };
    if content_bytes.is_none() && !folder_exists {
        return Err(NoteManagementError::NotFound {
            path: page_base.to_path_buf(),
        });
    }

    let removed_content = if content_bytes.is_some() {
        if let Err(source) = fs::remove_file(&content_full) {
            return Err(io_error(&content_full, source));
        }
        true
    } else {
        false
    };
    if folder_exists && let Err(source) = remove_directory_tree(&folder_full) {
        if removed_content && let Some(bytes) = &content_bytes {
            let _ = fs::write(&content_full, bytes);
        }
        return Err(io_error(&folder_full, source));
    }
    Ok(DeletedPage {
        base_path: page_base.to_path_buf(),
        content_bytes,
        directories,
        files,
    })
}

/// Restores a previously deleted page subtree from its exact snapshot if all paths are free.
///
/// # Errors
///
/// Returns an error when the page path is invalid or occupied, its parent folder is missing,
/// or files cannot be written.
pub fn restore_deleted_page(
    root: &Path,
    deleted: &DeletedPage,
) -> Result<PathBuf, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(&deleted.base_path)?;
    let parent = deleted.base_path.parent().unwrap_or_else(|| Path::new(""));
    resolve_existing_folder(&root, parent)?;

    let content_rel = page_content_path(&deleted.base_path);
    let content_full = root.join(&content_rel);
    let folder_full = root.join(&deleted.base_path);
    if deleted.content_bytes.is_some() {
        ensure_target_free(&content_full)?;
    }
    if !deleted.directories.is_empty() || !deleted.files.is_empty() {
        ensure_target_free(&folder_full)?;
    }
    for directory in &deleted.directories {
        validate_relative_path(directory)?;
    }
    for file in &deleted.files {
        validate_relative_path(&file.relative_path)?;
    }

    let mut created_dirs = Vec::new();
    let mut created_files = Vec::new();
    let result = (|| -> Result<(), NoteManagementError> {
        for directory in &deleted.directories {
            let full = root.join(directory);
            fs::create_dir(&full).map_err(|source| io_error(&full, source))?;
            created_dirs.push(full);
        }
        if let Some(bytes) = &deleted.content_bytes {
            // Parent of a root page content file is the notebook root itself.
            crate::document::note::atomic_write(&content_full, bytes)?;
            created_files.push(content_full.clone());
        }
        for file in &deleted.files {
            let full = root.join(&file.relative_path);
            crate::document::note::atomic_write(&full, &file.bytes)?;
            created_files.push(full);
        }
        Ok(())
    })();
    if let Err(error) = result {
        for file in created_files.iter().rev() {
            let _ = fs::remove_file(file);
        }
        cleanup_created_dirs(&created_dirs);
        return Err(error);
    }
    Ok(deleted.base_path.clone())
}

/// Materializes an in-memory draft as a marker-valid note without injecting a heading.
///
/// The validated relative `.md` path must not already exist, so non-note files
/// and concurrent targets are never overwritten. Missing parent directories
/// are created safely without following symlinks and removed again if writing
/// fails. The body is stored exactly as provided, with managed front matter
/// carrying `mime: application/x-cartapacio-note` and the supplied title.
///
/// # Errors
///
/// Returns an error when the path is invalid or hidden, a parent component is
/// not a real directory, the target or page bundle collides, or writing fails.
pub fn materialize_draft_note(
    root: &Path,
    relative_content: &Path,
    title: &str,
    body: &str,
    now: DateTime<FixedOffset>,
) -> Result<Note, NoteManagementError> {
    let note = Note::new(title, body, now);
    materialize_note_file(root, relative_content, &note)?;
    Ok(note)
}

/// Writes a brand-new note file at a source-less draft path with parent creation.
///
/// The caller-supplied note metadata, including tags and unknown fields, is
/// serialized canonically with the managed marker by [`write_note_file`]. The
/// target and bundle conflicts, safe parent creation, symlink rejection, and
/// failed-write cleanup rules match [`materialize_draft_note`].
///
/// # Errors
///
/// Returns an error when the path is invalid or hidden, a parent component is
/// not a real directory, the target or page bundle collides, or writing fails.
pub fn materialize_note_file(
    root: &Path,
    relative_content: &Path,
    note: &Note,
) -> Result<(), NoteManagementError> {
    validate_note_relative(relative_content)?;
    let root = canonical_root(root)?;
    let components: Vec<OsString> = relative_content
        .components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    let Some((file_name, parent_components)) = components.split_last() else {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("note path has no file name: {}", relative_content.display()),
        });
    };
    let mut current = root.clone();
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
                        relative_content.display()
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
    let result = (|| -> Result<(), NoteManagementError> {
        ensure_target_free(&target)?;
        if let Some(base) = page_base_from_content(relative_content) {
            let bundle = root.join(&base);
            match fs::symlink_metadata(&bundle) {
                Ok(metadata) if metadata.file_type().is_symlink() => {
                    return Err(NoteManagementError::InvalidPath {
                        reason: format!("page bundle is a symlink: {}", base.display()),
                    });
                }
                Ok(metadata) if metadata.is_dir() => {}
                Ok(_) => return Err(NoteManagementError::AlreadyExists),
                Err(source) if source.kind() == io::ErrorKind::NotFound => {}
                Err(source) => return Err(io_error(&bundle, source)),
            }
        }
        write_note_file(&target, note)?;
        Ok(())
    })();
    if result.is_err() {
        cleanup_created_dirs(&created_dirs);
    }
    result
}

/// Creates a new Markdown note at a validated relative path, creating missing parent folders.
///
/// The created body starts with a level-one heading derived from the supplied
/// title or, when the title is empty, the visible placeholder title of the
/// target page base.
///
/// # Errors
///
/// Returns an error when the title or path is invalid, a page already exists at the target,
/// a parent component is not a real folder, or the note cannot be written.
pub fn create_note_at_path(
    root: &Path,
    relative_path: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
) -> Result<PathBuf, NoteManagementError> {
    create_note_at_path_with_template(root, relative_path, title, now, None)
}

/// Creates a new Markdown note like [`create_note_at_path`] with an optional template body.
///
/// The created body starts with the automatic level-one heading and appends a
/// non-blank `template_body` after a blank line.
///
/// # Errors
///
/// Returns the same errors as [`create_note_at_path`].
pub fn create_note_at_path_with_template(
    root: &Path,
    relative_path: &Path,
    title: &str,
    now: DateTime<FixedOffset>,
    template_body: Option<&str>,
) -> Result<PathBuf, NoteManagementError> {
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

    let mut current = root.clone();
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
    let page_base = page_base_from_content(relative_path);
    let base_for_title = page_base.as_deref().unwrap_or(relative_path);
    let result = (|| {
        ensure_target_free(&target)?;
        if let Some(base) = &page_base {
            let folder_target = root.join(base);
            ensure_target_free(&folder_target)?;
        }
        write_new_note(&target, title, base_for_title, now, template_body)?;
        Ok(())
    })();
    if let Err(error) = result {
        cleanup_created_dirs(&created_dirs);
        return Err(error);
    }
    Ok(relative_path.to_path_buf())
}

/// Writes a new note with managed metadata and an initial title heading.
fn write_new_note(
    target: &Path,
    title: &str,
    base: &Path,
    now: DateTime<FixedOffset>,
    template_body: Option<&str>,
) -> Result<(), NoteManagementError> {
    let body = new_note_body(title, base, template_body);
    let note = Note::new(title, &body, now);
    write_note_file(target, &note)?;
    Ok(())
}

/// Renders a new page body with the automatic title heading and optional template body.
fn new_note_body(title: &str, base: &Path, template_body: Option<&str>) -> String {
    let display_title = page_display_title(title, base);
    let heading = normalize_heading_title(&display_title);
    template_body
        .filter(|body| !body.trim().is_empty())
        .map_or_else(
            || format!("# {heading}\n"),
            |body| format!("# {heading}\n\n{body}"),
        )
}

/// Normalizes line breaks so a display title remains one ATX heading line.
fn normalize_heading_title(title: &str) -> String {
    title.replace("\r\n", " ").replace(['\r', '\n'], " ")
}

/// Removes newly created empty parent directories in reverse creation order after a failure.
fn cleanup_created_dirs(created_dirs: &[PathBuf]) {
    for directory in created_dirs.iter().rev() {
        let _ = fs::remove_dir(directory);
    }
}

/// Returns optional marker-valid content file path and folder path for a page.
///
/// Missing page returns `NotFound`; symlink or non-regular entries are rejected.
/// A regular sibling `.md` file without the Cartapacio marker is an unmanaged
/// non-note and is ignored as page content, so folder-only pending pages remain
/// operable while unmanaged files are left untouched.
fn page_items(
    root: &Path,
    page_base: &Path,
) -> Result<(Option<PathBuf>, Option<PathBuf>), NoteManagementError> {
    let content = page_content_file(root, page_base)?;
    let folder_full = root.join(page_base);
    let folder = match fs::symlink_metadata(&folder_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!("page folder is not a directory: {}", page_base.display()),
            });
        }
        Ok(_) => Some(folder_full),
        Err(source) if source.kind() == io::ErrorKind::NotFound => None,
        Err(source) => return Err(io_error(&folder_full, source)),
    };
    if content.is_none() && folder.is_none() {
        return Err(NoteManagementError::NotFound {
            path: page_base.to_path_buf(),
        });
    }
    Ok((content, folder))
}

/// Returns the content path when the sibling `.md` file is a marker-valid note.
///
/// Non-note regular files are unmanaged resources outside page identity and are
/// reported as absent rather than loaded, moved, or deleted. Symlinks and
/// non-regular entries at the content path are rejected as invalid.
fn page_content_file(
    root: &Path,
    page_base: &Path,
) -> Result<Option<PathBuf>, NoteManagementError> {
    let content_full = root.join(page_content_path(page_base));
    match fs::symlink_metadata(&content_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "page content is not a regular file: {}",
                    page_base.display()
                ),
            })
        }
        Ok(_) => match inspect_note_file_header(&content_full) {
            Ok(HeaderInspection::Note(_)) => Ok(Some(content_full)),
            Ok(HeaderInspection::NotNote) | Err(_) => Ok(None),
        },
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(source) => Err(io_error(&content_full, source)),
    }
}

/// Stages and relocates a page's optional content file and folder to a new base path.
fn relocate_page_items(
    root: &Path,
    old_base: &Path,
    new_base: &Path,
    updated_note: Option<&Note>,
    has_content: bool,
) -> Result<(), NoteManagementError> {
    let old_content = root.join(page_content_path(old_base));
    let old_folder = root.join(old_base);
    let new_content = root.join(page_content_path(new_base));
    let new_folder = root.join(new_base);
    let has_folder = fs::symlink_metadata(&old_folder).is_ok();

    let temp_folder = if has_folder {
        let temp = unique_staging_path(&old_folder, "folder");
        fs::rename(&old_folder, &temp).map_err(|source| io_error(&old_folder, source))?;
        Some(temp)
    } else {
        None
    };
    let temp_content = if has_content {
        let temp = unique_staging_path(&old_content, "content");
        if let Err(source) = fs::rename(&old_content, &temp) {
            if let Some(folder) = &temp_folder {
                let _ = fs::rename(folder, &old_folder);
            }
            return Err(io_error(&old_content, source));
        }
        Some(temp)
    } else {
        None
    };

    let folder_placed = if let Some(folder) = &temp_folder {
        if let Err(source) = fs::rename(folder, &new_folder) {
            restore_staged(temp_content.as_ref(), &old_content);
            restore_staged(temp_folder.as_ref(), &old_folder);
            return Err(io_error(&new_folder, source));
        }
        true
    } else {
        false
    };

    if let Some(content) = &temp_content {
        if let Some(note) = updated_note {
            if let Err(error) = write_note_file(&new_content, note) {
                if folder_placed {
                    let _ = fs::rename(&new_folder, &old_folder);
                }
                restore_staged(temp_content.as_ref(), &old_content);
                return Err(NoteManagementError::Note(error));
            }
            if let Err(source) = fs::remove_file(content) {
                let _ = fs::remove_file(&new_content);
                if folder_placed {
                    let _ = fs::rename(&new_folder, &old_folder);
                }
                restore_staged(temp_content.as_ref(), &old_content);
                return Err(io_error(content, source));
            }
        } else if let Err(source) = fs::rename(content, &new_content) {
            if folder_placed {
                let _ = fs::rename(&new_folder, &old_folder);
            }
            restore_staged(temp_content.as_ref(), &old_content);
            return Err(io_error(&new_content, source));
        }
    }
    Ok(())
}

/// Moves a staged temporary path back to its original path when possible.
fn restore_staged(staged: Option<&PathBuf>, original: &Path) {
    if let Some(staged) = staged
        && staged.as_path() != original
    {
        let _ = fs::rename(staged, original);
    }
}

/// Builds a hidden temporary sibling path for staged page operations.
fn unique_staging_path(target: &Path, label: &str) -> PathBuf {
    static NEXT_ID: AtomicU64 = AtomicU64::new(0);
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let parent = target.parent().unwrap_or_else(|| Path::new(""));
    let name = target.file_name().map_or_else(
        || "page".to_owned(),
        |value| value.to_string_lossy().into_owned(),
    );
    parent.join(format!(
        ".{name}.cartapacio-{label}-{}-{id}",
        std::process::id()
    ))
}

/// Ensures the destination page's folder exists, creating it when only its content file existed.
fn ensure_page_folder(
    root: &Path,
    destination_parent: &Path,
) -> Result<Option<PathBuf>, NoteManagementError> {
    if destination_parent.as_os_str().is_empty() {
        return Ok(None);
    }
    let folder = root.join(destination_parent);
    match fs::symlink_metadata(&folder) {
        Ok(metadata) if metadata.is_dir() && !metadata.file_type().is_symlink() => Ok(None),
        Ok(_) => Err(NoteManagementError::InvalidPath {
            reason: format!(
                "destination is not a real folder: {}",
                destination_parent.display()
            ),
        }),
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            fs::create_dir(&folder).map_err(|source| io_error(&folder, source))?;
            Ok(Some(folder))
        }
        Err(source) => Err(io_error(&folder, source)),
    }
}

/// Snapshots a directory tree relative to the notebook root and rejects symlinks/special files.
fn snapshot_directory(
    root: &Path,
    relative_dir: &Path,
    directories: &mut Vec<PathBuf>,
    files: &mut Vec<DeletedFile>,
) -> Result<(), NoteManagementError> {
    let full_dir = root.join(relative_dir);
    directories.push(relative_dir.to_path_buf());
    let entries = fs::read_dir(&full_dir).map_err(|source| io_error(&full_dir, source))?;
    for entry in entries {
        let entry = entry.map_err(|source| io_error(&full_dir, source))?;
        let entry_path = entry.path();
        let metadata =
            fs::symlink_metadata(&entry_path).map_err(|source| io_error(&entry_path, source))?;
        let relative_path = relative_dir.join(entry.file_name());
        if metadata.file_type().is_symlink() || (!metadata.is_dir() && !metadata.is_file()) {
            return Err(NoteManagementError::UnsupportedEntry {
                path: relative_path,
            });
        }
        if metadata.is_dir() {
            snapshot_directory(root, &relative_path, directories, files)?;
        } else {
            let bytes = fs::read(&entry_path).map_err(|source| io_error(&entry_path, source))?;
            files.push(DeletedFile {
                relative_path,
                bytes,
            });
        }
    }
    Ok(())
}

/// Removes a real directory tree without intentionally following symlinks.
fn remove_directory_tree(directory: &Path) -> io::Result<()> {
    let entries = fs::read_dir(directory)?;
    for entry in entries {
        let entry = entry?;
        let path = entry.path();
        let file_type = entry.file_type()?;
        if file_type.is_dir() && !file_type.is_symlink() {
            remove_directory_tree(&path)?;
        } else {
            fs::remove_file(&path)?;
        }
    }
    fs::remove_dir(directory)
}
