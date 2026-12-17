//! Page resource bundles, deterministic asset discovery, and bundle-safe names.
//!
//! Every page `X` owns sibling directory `X/` as its resource bundle; a pending
//! page owns its directory until its content file is created. Files inside the
//! bundle belong to the nearest owning page unless they are marker-valid
//! subpage content files or lie inside a descendant page's own bundle. Asset
//! folders without pages are transparent and owned by the enclosing page.
//! Unmanaged files outside any page bundle are never listed or modified.

use std::collections::BTreeSet;
use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::document::note::{HeaderInspection, inspect_note_file_header};
use crate::notebook::config::{content_path_is_ignored, folder_path_is_ignored};
use crate::notebook::links::{LinkRewriteError, rewrite_asset_links_with_ignored};
use crate::notebook::paths::{
    canonical_root, ensure_target_free, resolve_existing_folder, validate_existing_components,
    validate_page_relative, validate_relative_path,
};
use crate::notebook::{
    NoteManagementError, Page, join_relative, materialize_draft_note, page_content_path,
};

#[cfg(test)]
mod tests;

/// Returns the absolute or root-relative bundle folder path for a page base.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::resources::bundle_path;
///
/// assert_eq!(
///     bundle_path(Path::new("/notebook"), Path::new("Projects/Plan")),
///     Path::new("/notebook/Projects/Plan")
/// );
/// ```
#[must_use]
pub fn bundle_path(root: &Path, page_base: &Path) -> PathBuf {
    root.join(page_base)
}

/// Joins a bundle-relative asset path onto the owning page's bundle folder.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::resources::asset_full_path;
///
/// assert_eq!(
///     asset_full_path(Path::new("/notebook"), Path::new("Projects"), Path::new("diagrams/a.svg")),
///     Path::new("/notebook/Projects/diagrams/a.svg")
/// );
/// ```
#[must_use]
pub fn asset_full_path(root: &Path, page_base: &Path, bundle_relative: &Path) -> PathBuf {
    bundle_path(root, page_base).join(bundle_relative)
}

/// Lists the assets owned by `page` as sorted bundle-relative paths.
///
/// Valid subpage content files and every descendant page bundle are excluded
/// because those belong to the subpage. Transparent asset folders are walked
/// recursively, hidden entries and symlinks are skipped, and ignored folders
/// are omitted. The returned paths are sorted deterministically
/// case-insensitively with a stable exact-path tiebreak.
///
/// # Errors
///
/// Returns an error when the bundle directory or a nested asset folder cannot
/// be read or contains a non-directory, non-file entry that is not skipped.
pub fn list_resources(
    root: &Path,
    page: &Page,
    ignored_folders: &[PathBuf],
) -> Result<Vec<PathBuf>, NoteManagementError> {
    let mut owned_pages = BTreeSet::new();
    let mut owned_content = BTreeSet::new();
    collect_owned_page_paths(page, &mut owned_pages, &mut owned_content);
    let bundle = bundle_path(root, &page.base_path);
    let metadata = match fs::symlink_metadata(&bundle) {
        Ok(metadata) => metadata,
        Err(source) if source.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(source) => return Err(io_error(&bundle, source)),
    };
    if metadata.file_type().is_symlink() {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("page bundle is a symlink: {}", page.base_path.display()),
        });
    }
    if !metadata.is_dir() {
        return Ok(Vec::new());
    }
    let mut assets = Vec::new();
    collect_assets(
        &bundle,
        &page.base_path,
        Path::new(""),
        ignored_folders,
        &owned_pages,
        &owned_content,
        &mut assets,
    )?;
    sort_asset_paths(&mut assets);
    Ok(assets)
}

/// Collects absolute page-base and content paths for all descendant subpages.
fn collect_owned_page_paths(
    page: &Page,
    owned_pages: &mut BTreeSet<PathBuf>,
    owned_content: &mut BTreeSet<PathBuf>,
) {
    for subpage in &page.subpages {
        owned_pages.insert(subpage.base_path.clone());
        if subpage.has_content_file {
            owned_content.insert(page_content_path(&subpage.base_path));
        }
        collect_owned_page_paths(subpage, owned_pages, owned_content);
    }
}

/// Recursively gathers asset paths below one bundle directory.
///
/// `notebook_relative` tracks the path relative to the notebook root for
/// ownership and ignore checks, while `bundle_relative` tracks the asset path
/// exposed to callers and the resource explorer.
fn collect_assets(
    directory: &Path,
    notebook_relative: &Path,
    bundle_relative: &Path,
    ignored_folders: &[PathBuf],
    owned_pages: &BTreeSet<PathBuf>,
    owned_content: &BTreeSet<PathBuf>,
    assets: &mut Vec<PathBuf>,
) -> Result<(), NoteManagementError> {
    let entries = fs::read_dir(directory).map_err(|source| io_error(directory, source))?;
    for entry in entries {
        let entry = entry.map_err(|source| io_error(directory, source))?;
        let name = entry.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let entry_path = entry.path();
        let file_type = entry
            .file_type()
            .map_err(|source| io_error(&entry_path, source))?;
        if file_type.is_symlink() {
            continue;
        }
        let child_notebook = join_relative(notebook_relative, &name);
        let child_bundle = join_relative(bundle_relative, &name);
        if file_type.is_dir() {
            if folder_path_is_ignored(&child_notebook, ignored_folders)
                || contains_owned_page(owned_pages, &child_notebook)
            {
                continue;
            }
            collect_assets(
                &entry_path,
                &child_notebook,
                &child_bundle,
                ignored_folders,
                owned_pages,
                owned_content,
                assets,
            )?;
        } else if file_type.is_file() {
            if content_path_is_ignored(&child_notebook, ignored_folders)
                || owned_content.contains(&child_notebook)
            {
                continue;
            }
            assets.push(child_bundle);
        }
    }
    Ok(())
}

/// Returns whether `relative` is a descendant page base or lies inside one.
///
/// A directory matching a subpage base is skipped whole; a transparent asset
/// folder cannot contain an owned descendant page because pending pages are
/// recorded explicitly in the page tree.
fn contains_owned_page(owned_pages: &BTreeSet<PathBuf>, relative: &Path) -> bool {
    owned_pages
        .iter()
        .any(|base| base == relative || relative.starts_with(base))
}

/// Orders bundle-relative asset paths deterministically.
fn sort_asset_paths(paths: &mut [PathBuf]) {
    paths.sort_by(|left, right| {
        let left_text = left.to_string_lossy();
        let right_text = right.to_string_lossy();
        left_text
            .to_lowercase()
            .cmp(&right_text.to_lowercase())
            .then_with(|| left_text.cmp(&right_text))
            .then_with(|| left.cmp(right))
    });
}

/// Chooses a collision-safe file name by suffixing before the extension.
///
/// The desired name is returned when it is not present in `existing`. On
/// collision the smallest numeric suffix (`-2`, `-3`, ...) that is free is
/// inserted before the final extension, keeping names such as `photo.jpg` as
/// `photo-2.jpg`. Empty stems fall back to `file`.
///
/// # Examples
///
/// ```
/// use cartapacio::notebook::resources::collision_safe_name;
///
/// let existing = ["photo.jpg".to_owned(), "photo-2.jpg".to_owned()];
/// assert_eq!(collision_safe_name("photo.jpg", &existing), "photo-3.jpg");
/// assert_eq!(collision_safe_name("report.pdf", &existing), "report.pdf");
/// ```
#[must_use]
pub fn collision_safe_name(desired: &str, existing: &[String]) -> String {
    if !existing.iter().any(|name| name == desired) {
        return desired.to_owned();
    }
    let path = Path::new(desired);
    let extension = path
        .extension()
        .map(|value| value.to_string_lossy().into_owned());
    let stem = path
        .file_stem()
        .map(|value| value.to_string_lossy().into_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "file".to_owned());
    for number in 2_u64.. {
        let candidate = extension.as_ref().map_or_else(
            || format!("{stem}-{number}"),
            |extension| format!("{stem}-{number}.{extension}"),
        );
        if !existing.iter().any(|name| name == &candidate) {
            return candidate;
        }
    }
    unreachable!("u64 range always yields a free name eventually")
}

/// Returns a collision-safe name for a new entry inside `directory`.
///
/// Reads the directory entries when it exists and delegates name selection to
/// [`collision_safe_name`]. Missing directories have no collisions.
///
/// # Errors
///
/// Returns an error when the directory exists but cannot be read.
pub fn collision_safe_name_in_dir(
    directory: &Path,
    desired: &str,
) -> Result<String, NoteManagementError> {
    let existing = match fs::read_dir(directory) {
        Ok(entries) => {
            let mut names = Vec::new();
            for entry in entries {
                let entry = entry.map_err(|source| io_error(directory, source))?;
                names.push(entry.file_name().to_string_lossy().into_owned());
            }
            names
        }
        Err(source) if source.kind() == io::ErrorKind::NotFound => Vec::new(),
        Err(source) => return Err(io_error(directory, source)),
    };
    Ok(collision_safe_name(desired, &existing))
}

/// Reports whether a path has a supported inline image extension.
///
/// Recognizes PNG, JPEG, GIF, SVG, and WebP assets case-insensitively.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::resources::is_supported_image;
///
/// assert!(is_supported_image(Path::new("diagram.SVG")));
/// assert!(!is_supported_image(Path::new("report.pdf")));
/// ```
#[must_use]
pub fn is_supported_image(path: &Path) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .is_some_and(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "png" | "jpg" | "jpeg" | "gif" | "svg" | "webp"
            )
        })
}

/// Result of adding one or more files to a page bundle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResourceAdd {
    /// Bundle-relative paths of the copied assets in creation order.
    pub added: Vec<PathBuf>,
    /// Whether the pending page note was materialized before copying.
    pub materialized: bool,
}

/// Result of renaming or moving an asset within its page bundle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResourceRename {
    /// Previous bundle-relative asset path.
    pub old_path: PathBuf,
    /// New bundle-relative asset path.
    pub new_path: PathBuf,
    /// Notes whose Markdown links could not be rewritten.
    pub rewrite_errors: Vec<LinkRewriteError>,
    /// Whether the pending page note was materialized before moving.
    pub materialized: bool,
}

/// Exact-byte snapshot of a deleted resource for conflict-safe undo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedResource {
    /// Notebook-relative base path of the owning page.
    pub page_base: PathBuf,
    /// Bundle-relative path of the deleted asset.
    pub relative_path: PathBuf,
    /// Exact original bytes.
    pub bytes: Vec<u8>,
}

/// Ensures a pending page has a marker-valid content file before asset mutations.
///
/// Returns `true` when the pending note file was created with the directory
/// name as its title and an empty body, or `false` when the page already has a
/// valid content file. Non-note files at the content path are never overwritten
/// and are reported as collisions.
///
/// # Errors
///
/// Returns an error when the page base is invalid, missing, collides with a
/// non-note file, or the note file cannot be written.
pub fn ensure_page_materialized(
    root: &Path,
    page_base: &Path,
    now: DateTime<FixedOffset>,
) -> Result<bool, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    let content_full = root.join(page_content_path(page_base));
    match fs::symlink_metadata(&content_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "page content is not a regular file: {}",
                    page_base.display()
                ),
            });
        }
        Ok(_) => {
            return match inspect_note_file_header(&content_full) {
                Ok(HeaderInspection::Note(_)) => Ok(false),
                Ok(HeaderInspection::NotNote) | Err(_) => Err(NoteManagementError::AlreadyExists),
            };
        }
        Err(source) if source.kind() == io::ErrorKind::NotFound => {}
        Err(source) => return Err(io_error(&content_full, source)),
    }
    let bundle = root.join(page_base);
    let metadata = match fs::symlink_metadata(&bundle) {
        Ok(metadata) => metadata,
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(NoteManagementError::NotFound {
                path: page_base.to_path_buf(),
            });
        }
        Err(source) => return Err(io_error(&bundle, source)),
    };
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err(NoteManagementError::InvalidPath {
            reason: format!("page bundle is not a directory: {}", page_base.display()),
        });
    }
    let title = page_base.file_name().map_or_else(
        || "Untitled".to_owned(),
        |name| name.to_string_lossy().into_owned(),
    );
    materialize_draft_note(&root, &page_content_path(page_base), &title, "", now)?;
    Ok(true)
}

/// Copies selected files into a page's bundle with collision-safe names.
///
/// The bundle directory is created lazily when absent. Each source must be a
/// regular non-symlink file with a visible file name; existing assets are never
/// overwritten because colliding names receive `-2`, `-3`, … before their
/// extension. A pending page's marker-valid note is materialized first. If any
/// copy fails, files and directories created by this call are rolled back.
///
/// # Errors
///
/// Returns an error when the page or a source is invalid, a file cannot be
/// copied, or the pending note cannot be materialized.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::resources::add_resources;
/// use chrono::DateTime;
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-add-resource-{}",
///     std::process::id()
/// ));
/// fs::create_dir_all(root.join("X")).unwrap();
/// fs::write(
///     root.join("X.md"),
///     "---\nmime: application/x-cartapacio-note\n---\n",
/// ).unwrap();
/// let source = root.join("photo.jpg");
/// fs::write(&source, b"photo").unwrap();
/// let result = add_resources(
///     &root,
///     Path::new("X"),
///     &[source],
///     DateTime::parse_from_rfc3339("2026-12-15T10:00:00+00:00").unwrap(),
/// ).unwrap();
/// assert_eq!(result.added, vec![PathBuf::from("photo.jpg")]);
/// let _ = fs::remove_dir_all(&root);
/// ```
pub fn add_resources(
    root: &Path,
    page_base: &Path,
    sources: &[PathBuf],
    now: DateTime<FixedOffset>,
) -> Result<ResourceAdd, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    for source in sources {
        let metadata = fs::symlink_metadata(source).map_err(|error| io_error(source, error))?;
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "resource source is not a regular file: {}",
                    source.display()
                ),
            });
        }
        let name = source
            .file_name()
            .ok_or_else(|| NoteManagementError::InvalidPath {
                reason: format!("resource source has no file name: {}", source.display()),
            })?;
        if name.to_string_lossy().starts_with('.') {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "hidden resource names are not allowed: {}",
                    source.display()
                ),
            });
        }
    }
    let materialized = ensure_page_materialized(&root, page_base, now)?;
    let (bundle, created_bundle) = match ensure_bundle_directory(&root, page_base) {
        Ok(result) => result,
        Err(error) => {
            rollback_materialized_note(&root, page_base, materialized);
            return Err(error);
        }
    };
    let mut added = Vec::new();
    let mut added_full = Vec::new();
    let result = (|| -> Result<(), NoteManagementError> {
        for source in sources {
            let name = source
                .file_name()
                .map_or_default(|name| name.to_string_lossy().into_owned());
            let target_name = collision_safe_name_in_dir(&bundle, &name)?;
            let target = bundle.join(&target_name);
            copy_file_new(source, &target)?;
            added_full.push(target);
            added.push(PathBuf::from(target_name));
        }
        Ok(())
    })();
    if let Err(error) = result {
        for path in added_full.iter().rev() {
            let _ = fs::remove_file(path);
        }
        if created_bundle {
            let _ = fs::remove_dir(&bundle);
        }
        rollback_materialized_note(&root, page_base, materialized);
        return Err(error);
    }
    Ok(ResourceAdd {
        added,
        materialized,
    })
}

/// Removes a pending page note created by a failed add operation.
fn rollback_materialized_note(root: &Path, page_base: &Path, materialized: bool) {
    if materialized {
        let _ = fs::remove_file(root.join(page_content_path(page_base)));
    }
}

/// Renames or moves an asset within its page bundle and rewrites references.
///
/// The new name is resolved as a single file name in the asset's current
/// directory, or as a bundle-relative path when it contains directory
/// separators. Hidden, escaping, absolute, or colliding names are rejected
/// before any file or pending note is touched. After a successful move,
/// relative Markdown links and images pointing to the old asset path are
/// rewritten through the shared link rewriter; rewrite failures are collected
/// in the result without rolling back the moved file.
///
/// # Errors
///
/// Returns an error when the page or asset is invalid or missing, the target
/// name is invalid or occupied, or moving the asset fails.
pub fn rename_resource(
    root: &Path,
    page_base: &Path,
    old_relative: &Path,
    new_name: &str,
    now: DateTime<FixedOffset>,
) -> Result<ResourceRename, NoteManagementError> {
    rename_resource_with_ignored(root, page_base, old_relative, new_name, now, &[])
}

/// Renames an asset while excluding configured ignored folders from link rewriting.
///
/// Behaves like [`rename_resource`] but passes `ignored_folders` to the shared
/// rewrite engine so notes inside ignored folders remain untouched on disk.
///
/// # Errors
///
/// Returns the same errors as [`rename_resource`].
pub fn rename_resource_with_ignored(
    root: &Path,
    page_base: &Path,
    old_relative: &Path,
    new_name: &str,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
) -> Result<ResourceRename, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_relative_path(old_relative)?;
    if old_relative.as_os_str().is_empty() {
        return Err(NoteManagementError::InvalidPath {
            reason: "resource path cannot be empty".to_owned(),
        });
    }
    let old_bundle_relative = old_relative.to_path_buf();
    let old_notebook_relative = page_base.join(&old_bundle_relative);
    validate_existing_components(&root, &old_notebook_relative)?;
    let old_full = root.join(&old_notebook_relative);
    let old_metadata = match fs::symlink_metadata(&old_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "resource is not a regular file: {}",
                    old_bundle_relative.display()
                ),
            });
        }
        Ok(metadata) => metadata,
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(NoteManagementError::NotFound {
                path: old_bundle_relative,
            });
        }
        Err(source) => return Err(io_error(&old_full, source)),
    };
    let _ = old_metadata;
    let new_bundle_relative = resolve_rename_target(old_relative, new_name)?;
    validate_relative_path(&new_bundle_relative)?;
    if new_bundle_relative == old_bundle_relative {
        return Ok(ResourceRename {
            old_path: old_bundle_relative,
            new_path: new_bundle_relative,
            rewrite_errors: Vec::new(),
            materialized: false,
        });
    }
    let new_notebook_relative = page_base.join(&new_bundle_relative);
    let new_full = root.join(&new_notebook_relative);
    ensure_target_free(&new_full)?;
    let new_parent = new_bundle_relative
        .parent()
        .unwrap_or_else(|| Path::new(""));
    let _ = resolve_existing_folder(&root, &page_base.join(new_parent))?;
    let materialized = ensure_page_materialized(&root, page_base, now)?;
    if let Err(source) = fs::rename(&old_full, &new_full) {
        return Err(io_error(&new_full, source));
    }
    let rewrite_errors = rewrite_asset_links_with_ignored(
        &root,
        &old_notebook_relative,
        &new_notebook_relative,
        now,
        ignored_folders,
    );
    Ok(ResourceRename {
        old_path: old_bundle_relative,
        new_path: new_bundle_relative,
        rewrite_errors,
        materialized,
    })
}

/// Deletes one asset from a page bundle and returns an exact-byte undo snapshot.
///
/// A pending page's note file is materialized before deleting the asset. The
/// file bytes are read before removal so `Undo` can restore identical content
/// without relying on a trash directory.
///
/// # Errors
///
/// Returns an error when the page or asset is invalid or missing, the pending
/// note cannot be materialized, or the asset cannot be read or removed.
pub fn delete_resource(
    root: &Path,
    page_base: &Path,
    relative: &Path,
    now: DateTime<FixedOffset>,
) -> Result<DeletedResource, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_relative_path(relative)?;
    if relative.as_os_str().is_empty() {
        return Err(NoteManagementError::InvalidPath {
            reason: "resource path cannot be empty".to_owned(),
        });
    }
    let notebook_relative = page_base.join(relative);
    validate_existing_components(&root, &notebook_relative)?;
    let full = root.join(&notebook_relative);
    match fs::symlink_metadata(&full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!("resource is not a regular file: {}", relative.display()),
            });
        }
        Ok(_) => {}
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(NoteManagementError::NotFound {
                path: relative.to_path_buf(),
            });
        }
        Err(source) => return Err(io_error(&full, source)),
    }
    let _ = ensure_page_materialized(&root, page_base, now)?;
    let bytes = fs::read(&full).map_err(|source| io_error(&full, source))?;
    fs::remove_file(&full).map_err(|source| io_error(&full, source))?;
    Ok(DeletedResource {
        page_base: page_base.to_path_buf(),
        relative_path: relative.to_path_buf(),
        bytes,
    })
}

/// Restores a deleted resource at its original path when free, with exact bytes.
///
/// The target path is conflict-checked first and never overwritten. Missing
/// parent directories are not created implicitly beyond the existing page
/// bundle; a failed restore leaves the occupying file untouched.
///
/// # Errors
///
/// Returns an error when paths are invalid, the target is occupied, or the
/// bytes cannot be written atomically.
pub fn restore_deleted_resource(
    root: &Path,
    deleted: &DeletedResource,
) -> Result<PathBuf, NoteManagementError> {
    let root = canonical_root(root)?;
    validate_page_relative(&deleted.page_base)?;
    validate_relative_path(&deleted.relative_path)?;
    let notebook_relative = deleted.page_base.join(&deleted.relative_path);
    validate_existing_components(&root, &notebook_relative)?;
    let full = root.join(&notebook_relative);
    ensure_target_free(&full)?;
    let parent = notebook_relative.parent().unwrap_or_else(|| Path::new(""));
    let _ = resolve_existing_folder(&root, parent)?;
    crate::document::note::atomic_write(&full, &deleted.bytes)?;
    Ok(deleted.relative_path.clone())
}

/// Creates the page bundle folder safely when absent, returning whether it was created.
fn ensure_bundle_directory(
    root: &Path,
    page_base: &Path,
) -> Result<(PathBuf, bool), NoteManagementError> {
    let bundle = root.join(page_base);
    validate_existing_components(root, page_base)?;
    match fs::symlink_metadata(&bundle) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            Err(NoteManagementError::InvalidPath {
                reason: format!("page bundle is not a directory: {}", page_base.display()),
            })
        }
        Ok(_) => Ok((bundle, false)),
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            fs::create_dir(&bundle).map_err(|source| io_error(&bundle, source))?;
            Ok((bundle, true))
        }
        Err(source) => Err(io_error(&bundle, source)),
    }
}

/// Resolves a rename target relative to the asset's directory or bundle root.
fn resolve_rename_target(
    old_relative: &Path,
    new_name: &str,
) -> Result<PathBuf, NoteManagementError> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() {
        return Err(NoteManagementError::InvalidPath {
            reason: "resource name cannot be empty".to_owned(),
        });
    }
    let candidate = Path::new(trimmed);
    validate_relative_path(candidate)?;
    let component_count = candidate
        .components()
        .filter(|component| matches!(component, std::path::Component::Normal(_)))
        .count();
    if component_count == 0 {
        return Err(NoteManagementError::InvalidPath {
            reason: "resource name cannot be empty".to_owned(),
        });
    }
    if component_count == 1 {
        let parent = old_relative.parent().unwrap_or_else(|| Path::new(""));
        return Ok(if parent.as_os_str().is_empty() {
            candidate.to_path_buf()
        } else {
            parent.join(candidate)
        });
    }
    Ok(candidate.to_path_buf())
}

/// Copies one file to a brand-new target path without overwriting existing files.
fn copy_file_new(source: &Path, target: &Path) -> Result<(), NoteManagementError> {
    let mut input = fs::File::open(source).map_err(|error| io_error(source, error))?;
    let mut output = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(target)
        .map_err(|error| {
            if error.kind() == io::ErrorKind::AlreadyExists {
                NoteManagementError::AlreadyExists
            } else {
                io_error(target, error)
            }
        })?;
    if let Err(error) = io::copy(&mut input, &mut output) {
        drop(output);
        let _ = fs::remove_file(target);
        return Err(io_error(target, error));
    }
    Ok(())
}

/// Wraps an IO error with the path that caused it.
fn io_error(path: &Path, source: io::Error) -> NoteManagementError {
    NoteManagementError::Io {
        path: path.to_path_buf(),
        source,
    }
}
