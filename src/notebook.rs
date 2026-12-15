//! Notebook scanning and safe page, folder, and note management.
//!
//! A notebook is an ordinary folder whose non-hidden subdirectories and `.md`
//! files form one page tree. Page `X` stores content in sibling `X.md` and
//! subpages in folder `X/`; a folder without sibling `X.md` is an implicit
//! page. Mutation operations validate relative paths, reject hidden
//! components, symlinks, and escapes, and keep page subtrees together for
//! rename, move, delete, undo, and internal link rewriting.

use std::ffi::{OsStr, OsString};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, FixedOffset};

use crate::links::{LinkRewriteError, rewrite_links};
use crate::note::{Note, NoteError, load_note, write_note_file};

/// A page discovered while scanning a notebook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Page {
    /// Display name derived from the directory or file stem.
    pub name: String,
    /// Notebook-relative base path without the `.md` extension.
    pub base_path: PathBuf,
    /// Whether the sibling `.md` content file exists.
    pub has_content_file: bool,
    /// Nested subpages sorted alphabetically.
    pub subpages: Vec<Self>,
}

impl Page {
    /// Returns the notebook-relative Markdown content path for this page.
    #[must_use]
    pub fn content_path(&self) -> PathBuf {
        page_content_path(&self.base_path)
    }

    /// Reports whether this page has any nested subpages.
    #[must_use]
    pub const fn has_subpages(&self) -> bool {
        !self.subpages.is_empty()
    }
}

/// Scanned notebook folder with its root-relative page tree.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notebook {
    /// Canonical absolute path of the notebook root.
    pub root: PathBuf,
    /// Top-level pages sorted alphabetically.
    pub pages: Vec<Page>,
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

/// Result of renaming or moving a page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageChange {
    /// Previous notebook-relative page base path.
    pub old_base: PathBuf,
    /// New notebook-relative page base path.
    pub new_base: PathBuf,
    /// Notes whose internal links could not be rewritten after the change.
    pub rewrite_errors: Vec<LinkRewriteError>,
}

/// Snapshot of a file inside a deleted page folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedFile {
    /// Notebook-relative path of the deleted file.
    pub relative_path: PathBuf,
    /// Exact original bytes.
    pub bytes: Vec<u8>,
}

/// Snapshot of a deleted page sufficient for exact subtree undo restoration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedPage {
    /// Notebook-relative base path of the deleted page.
    pub base_path: PathBuf,
    /// Exact bytes of the sibling `.md` content file when present.
    pub content_bytes: Option<Vec<u8>>,
    /// Notebook-relative directories in parent-first order, including the page folder.
    pub directories: Vec<PathBuf>,
    /// Files inside the page folder with exact original bytes.
    pub files: Vec<DeletedFile>,
}

/// Errors returned by notebook page and folder management operations.
#[derive(Debug, thiserror::Error)]
pub enum NoteManagementError {
    /// A path is syntactically invalid, hidden, a symlink, or escapes the root.
    #[error("invalid path: {reason}")]
    InvalidPath {
        /// Human-readable explanation of why the path was rejected.
        reason: String,
    },
    /// A page, note, or folder already exists at the target path.
    #[error("a page with that name already exists")]
    AlreadyExists,
    /// The requested page does not exist.
    #[error("page not found: {path}")]
    NotFound {
        /// Relative base path or content path of the missing page.
        path: PathBuf,
    },
    /// The requested parent page or folder does not exist.
    #[error("section not found: {path}")]
    SectionNotFound {
        /// Relative path of the missing parent page.
        path: PathBuf,
    },
    /// A page title was empty after trimming whitespace.
    #[error("title cannot be empty")]
    EmptyTitle,
    /// A folder name was empty or contained no usable path segments.
    #[error("name cannot be empty")]
    EmptyName,
    /// A move targeted the folder that already contains the page.
    #[error("page is already in that folder")]
    SameLocation,
    /// A move targeted the page itself or one of its descendants.
    #[error("cannot move a page into itself or its subpages")]
    MoveIntoDescendant,
    /// A page folder contains an entry that cannot be safely removed or restored.
    #[error("unsupported entry in page folder: {path}")]
    UnsupportedEntry {
        /// Path of the unsupported entry.
        path: PathBuf,
    },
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

impl Notebook {
    /// Reports whether the notebook contains at least one page, including implicit pages.
    #[must_use]
    pub const fn has_pages(&self) -> bool {
        !self.pages.is_empty()
    }

    /// Finds a page by notebook-relative base path.
    #[must_use]
    pub fn find_page(&self, base_path: &Path) -> Option<&Page> {
        find_page_in(&self.pages, base_path)
    }

    /// Returns existing Markdown content paths in sidebar order for task and link scans.
    #[must_use]
    pub fn note_paths(&self) -> Vec<PathBuf> {
        let mut paths = Vec::new();
        collect_note_paths(&self.pages, &mut paths);
        paths
    }
}

/// Finds a page recursively by base path.
fn find_page_in<'a>(pages: &'a [Page], base_path: &Path) -> Option<&'a Page> {
    for page in pages {
        if page.base_path == base_path {
            return Some(page);
        }
        if let Some(found) = find_page_in(&page.subpages, base_path) {
            return Some(found);
        }
    }
    None
}

/// Appends existing content paths depth-first in sidebar order.
fn collect_note_paths(pages: &[Page], paths: &mut Vec<PathBuf>) {
    for page in pages {
        if page.has_content_file {
            paths.push(page.content_path());
        }
        collect_note_paths(&page.subpages, paths);
    }
}

/// Returns the notebook-relative `.md` content path for a page base path.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::page_content_path;
///
/// assert_eq!(
///     page_content_path(Path::new("Projects/Plan")),
///     Path::new("Projects/Plan.md")
/// );
/// ```
#[must_use]
pub fn page_content_path(base: &Path) -> PathBuf {
    let parent = base.parent().unwrap_or_else(|| Path::new(""));
    let Some(name) = base.file_name() else {
        return PathBuf::new();
    };
    let mut file_name = name.to_os_string();
    file_name.push(".md");
    parent.join(file_name)
}

/// Converts a notebook-relative `.md` content path back into its page base path.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::page_base_from_content;
///
/// assert_eq!(
///     page_base_from_content(Path::new("Projects/Plan.md")),
///     Some(Path::new("Projects/Plan").to_path_buf())
/// );
/// ```
#[must_use]
pub fn page_base_from_content(content: &Path) -> Option<PathBuf> {
    if content.extension() != Some(OsStr::new("md")) {
        return None;
    }
    let stem = content.file_stem()?;
    let parent = content.parent().unwrap_or_else(|| Path::new(""));
    Some(if parent.as_os_str().is_empty() {
        PathBuf::from(stem)
    } else {
        parent.join(stem)
    })
}

/// Reports whether `base_path` equals `ancestor` or lies inside that page's subtree.
#[must_use]
pub fn page_is_within(base_path: &Path, ancestor: &Path) -> bool {
    !ancestor.as_os_str().is_empty() && (base_path == ancestor || base_path.starts_with(ancestor))
}

/// Remaps a page base path when its ancestor page moves from `old_base` to `new_base`.
///
/// Returns `None` when `path` is outside the moved subtree.
#[must_use]
pub fn remap_base_path(path: &Path, old_base: &Path, new_base: &Path) -> Option<PathBuf> {
    if path == old_base {
        return Some(new_base.to_path_buf());
    }
    let suffix = path.strip_prefix(old_base).ok()?;
    Some(if suffix.as_os_str().is_empty() {
        new_base.to_path_buf()
    } else {
        new_base.join(suffix)
    })
}

/// Remaps a logical `.md` page path when its ancestor page moves.
///
/// Returns `None` when `path` is not a `.md` path inside the moved subtree.
#[must_use]
pub fn remap_content_path(path: &Path, old_base: &Path, new_base: &Path) -> Option<PathBuf> {
    let base = page_base_from_content(path)?;
    let remapped = remap_base_path(&base, old_base, new_base)?;
    Some(page_content_path(&remapped))
}

/// Scans a notebook root folder and returns its nested page tree.
///
/// # Errors
///
/// Returns an error when the root, or any nested non-hidden directory, cannot be read.
pub fn scan_notebook(root: &Path) -> Result<Notebook, NotebookError> {
    let canonical_root = fs::canonicalize(root).map_err(|source| NotebookError::Io {
        path: root.to_path_buf(),
        source,
    })?;
    let mut pages = Vec::new();
    scan_directory(&canonical_root, Path::new(""), &mut pages)?;
    sort_pages(&mut pages);
    Ok(Notebook {
        root: canonical_root,
        pages,
    })
}

/// Recursively scans one directory, merging same-stem folders and `.md` files into pages.
///
/// Hidden entries and symlinks are skipped so scanning never follows links out
/// of the notebook root. Entry names are converted lossily only for display;
/// actual relative paths keep the original OS strings.
fn scan_directory(
    directory: &Path,
    relative: &Path,
    pages: &mut Vec<Page>,
) -> Result<(), NotebookError> {
    let entries = fs::read_dir(directory).map_err(|source| NotebookError::Io {
        path: directory.to_path_buf(),
        source,
    })?;
    let mut directories: Vec<(OsString, PathBuf)> = Vec::new();
    let mut markdown_files: Vec<(OsString, PathBuf)> = Vec::new();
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
        let relative_path = join_relative(relative, &name);
        if file_type.is_dir() {
            directories.push((name, relative_path));
        } else if file_type.is_file()
            && entry_path.extension() == Some(OsStr::new("md"))
            && let Some(stem) = entry_path.file_stem()
        {
            markdown_files.push((stem.to_os_string(), relative_path));
        }
    }

    let mut matched_files = vec![false; markdown_files.len()];
    for (dir_name, base_path) in directories {
        let mut has_content_file = false;
        for (index, (stem, _)) in markdown_files.iter().enumerate() {
            if !matched_files[index] && stem == &dir_name {
                matched_files[index] = true;
                has_content_file = true;
                break;
            }
        }
        let mut subpages = Vec::new();
        scan_directory(&directory.join(&dir_name), &base_path, &mut subpages)?;
        sort_pages(&mut subpages);
        pages.push(Page {
            name: dir_name.to_string_lossy().into_owned(),
            base_path,
            has_content_file,
            subpages,
        });
    }

    for (index, (stem, content_path)) in markdown_files.into_iter().enumerate() {
        if matched_files[index] {
            continue;
        }
        let Some(base_path) = page_base_from_content(&content_path) else {
            continue;
        };
        pages.push(Page {
            name: stem.to_string_lossy().into_owned(),
            base_path,
            has_content_file: true,
            subpages: Vec::new(),
        });
    }
    Ok(())
}

/// Joins a relative directory path with an entry name.
fn join_relative(relative: &Path, name: &OsStr) -> PathBuf {
    if relative.as_os_str().is_empty() {
        PathBuf::from(name)
    } else {
        relative.join(name)
    }
}

/// Returns whether an entry name begins with a dot and should be ignored.
fn is_hidden(name: &OsStr) -> bool {
    name.to_string_lossy().starts_with('.')
}

/// Sorts sibling pages case-insensitively with a stable case-sensitive tiebreak.
fn sort_pages(pages: &mut [Page]) {
    pages.sort_by(|left, right| {
        compare_entries(
            (&left.name, &left.base_path),
            (&right.name, &right.base_path),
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

/// Returns the human-readable display title for a page title and base path.
///
/// A non-empty title wins. An empty title on an `unnamed-page-N` base displays
/// `Unnamed Page N`; other empty titles fall back to the page base name.
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::page_display_title;
///
/// assert_eq!(page_display_title("Welcome", Path::new("welcome")), "Welcome");
/// assert_eq!(
///     page_display_title("", Path::new("Unnamed/unnamed-page-2")),
///     "Unnamed Page 2"
/// );
/// assert_eq!(page_display_title("", Path::new("Projects")), "Projects");
/// ```
#[must_use]
pub fn page_display_title(title: &str, base_path: &Path) -> String {
    if !title.trim().is_empty() {
        return title.to_owned();
    }
    let name = base_path.file_name().map_or_else(
        || "Untitled".to_owned(),
        |name| name.to_string_lossy().into_owned(),
    );
    unnamed_page_number(&name).map_or(name, |number| format!("Unnamed Page {number}"))
}

/// Parses a canonical `unnamed-page-N` page base name into its positive number.
#[must_use]
pub fn unnamed_page_number(name: &str) -> Option<u64> {
    name.strip_prefix("unnamed-page-")
        .and_then(|suffix| suffix.parse::<u64>().ok())
        .filter(|number| *number > 0 && name == format!("unnamed-page-{number}"))
}

/// Loads the current display title for a page base from disk, falling back safely.
///
/// Malformed or unreadable content falls back to the page base display name.
#[must_use]
pub fn current_page_title(root: &Path, base_path: &Path) -> String {
    let content = root.join(page_content_path(base_path));
    let title = if content.is_file() {
        load_note(&content).map_or_else(|_| String::new(), |note| note.title)
    } else {
        String::new()
    };
    page_display_title(&title, base_path)
}

/// Returns the lowest free `unnamed-page-N` base path in a parent folder.
///
/// Both the `.md` content path and the same-named page folder are checked.
/// When `current_base` already matches a candidate, that candidate is treated
/// as free so clearing an already-untitled page's title keeps its base.
///
/// # Errors
///
/// Returns an error when checking whether a candidate path exists fails.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::Path;
/// use std::time::{SystemTime, UNIX_EPOCH};
///
/// use cartapacio::notebook::next_unnamed_base;
///
/// let unique = SystemTime::now()
///     .duration_since(UNIX_EPOCH)
///     .unwrap()
///     .as_nanos();
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-doctest-{}-{unique}",
///     std::process::id()
/// ));
/// fs::create_dir_all(&root).unwrap();
/// fs::write(root.join("unnamed-page-1.md"), "").unwrap();
/// let base = next_unnamed_base(&root, Path::new(""), None).unwrap();
/// assert_eq!(base, Path::new("unnamed-page-2"));
/// fs::remove_dir_all(root).unwrap();
/// ```
pub fn next_unnamed_base(
    root: &Path,
    parent_base: &Path,
    current_base: Option<&Path>,
) -> Result<PathBuf, NoteManagementError> {
    for number in 1_u64.. {
        let name = format!("unnamed-page-{number}");
        let base = join_relative(parent_base, OsStr::new(&name));
        if current_base == Some(base.as_path()) {
            return Ok(base);
        }
        let content_full = root.join(page_content_path(&base));
        let folder_full = root.join(&base);
        let content_occupied = path_occupied(&content_full)?;
        let folder_occupied = path_occupied(&folder_full)?;
        if !content_occupied && !folder_occupied {
            return Ok(base);
        }
    }
    unreachable!("u64 range always yields a free candidate eventually");
}

/// Reports whether any filesystem entry, including a dangling symlink, occupies a path.
fn path_occupied(path: &Path) -> Result<bool, NoteManagementError> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(source) => Err(io_error(path, source)),
    }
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
fn split_name_segments(name: &str) -> Vec<&str> {
    name.split(['/', '\\'])
        .map(str::trim)
        .filter(|segment| !segment.is_empty())
        .collect()
}

/// Creates a new page content file in the notebook root or inside a parent page.
///
/// A title may contain `/` or `\` separators to create nested page folders;
/// each folder segment and the final note name are slugified, and the YAML
/// title is the final segment.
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
    create_note_at_path(&root, &relative_content, leaf, now)
}

/// Creates and returns the content path of the next untitled page in a parent.
///
/// The page uses the lowest free `unnamed-page-N` base in `parent_base` and is
/// written immediately with an empty title and managed timestamps.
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
    let root = canonical_root(root)?;
    resolve_parent_page_folder(&root, parent_base)?;
    let base = next_unnamed_base(&root, parent_base, None)?;
    let relative_content = page_content_path(&base);
    create_note_at_path(&root, &relative_content, "", now)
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
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    let (content_path, _) = page_items(&root, page_base)?;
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
    relocate_page_items(&root, page_base, &new_base, updated_note.as_ref())?;
    let rewrite_errors = rewrite_links(&root, page_base, &new_base, now);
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
    let root = canonical_root(root)?;
    validate_page_relative(page_base)?;
    validate_existing_components(&root, page_base)?;
    page_items(&root, page_base)?;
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
    if let Err(error) = relocate_page_items(&root, page_base, &new_base, None) {
        if let Some(directory) = created_destination {
            let _ = fs::remove_dir(directory);
        }
        return Err(error);
    }
    let rewrite_errors = rewrite_links(&root, page_base, &new_base, now);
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
    let content_rel = page_content_path(page_base);
    let content_full = root.join(&content_rel);
    let folder_full = root.join(page_base);
    let content_bytes = match fs::symlink_metadata(&content_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "page content is not a regular file: {}",
                    content_rel.display()
                ),
            });
        }
        Ok(_) => Some(fs::read(&content_full).map_err(|source| io_error(&content_full, source))?),
        Err(source) if source.kind() == io::ErrorKind::NotFound => None,
        Err(source) => return Err(io_error(&content_full, source)),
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
            crate::note::atomic_write(&content_full, bytes)?;
            created_files.push(content_full.clone());
        }
        for file in &deleted.files {
            let full = root.join(&file.relative_path);
            crate::note::atomic_write(&full, &file.bytes)?;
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

/// Creates a new Markdown note at a validated relative path, creating missing parent folders.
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
    let result = (|| {
        ensure_target_free(&target)?;
        if let Some(base) = page_base_from_content(relative_path) {
            let folder_target = root.join(base);
            ensure_target_free(&folder_target)?;
        }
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

/// Returns optional content file path and whether a page folder exists for an existing page.
///
/// Missing page returns `NotFound`; symlink or non-regular entries are rejected.
fn page_items(
    root: &Path,
    page_base: &Path,
) -> Result<(Option<PathBuf>, Option<PathBuf>), NoteManagementError> {
    let content_full = root.join(page_content_path(page_base));
    let folder_full = root.join(page_base);
    let content = match fs::symlink_metadata(&content_full) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(NoteManagementError::InvalidPath {
                reason: format!(
                    "page content is not a regular file: {}",
                    page_base.display()
                ),
            });
        }
        Ok(_) => Some(content_full),
        Err(source) if source.kind() == io::ErrorKind::NotFound => None,
        Err(source) => return Err(io_error(&content_full, source)),
    };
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

/// Stages and relocates a page's optional content file and folder to a new base path.
fn relocate_page_items(
    root: &Path,
    old_base: &Path,
    new_base: &Path,
    updated_note: Option<&Note>,
) -> Result<(), NoteManagementError> {
    let old_content = root.join(page_content_path(old_base));
    let old_folder = root.join(old_base);
    let new_content = root.join(page_content_path(new_base));
    let new_folder = root.join(new_base);
    let has_folder = fs::symlink_metadata(&old_folder).is_ok();
    let has_content = fs::symlink_metadata(&old_content).is_ok();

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

/// Validates a non-empty notebook-relative page base path.
fn validate_page_relative(page_base: &Path) -> Result<(), NoteManagementError> {
    if page_base.as_os_str().is_empty() {
        return Err(NoteManagementError::InvalidPath {
            reason: "page path cannot be empty".to_owned(),
        });
    }
    validate_relative_path(page_base)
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

/// Rejects symlink or non-directory components along an existing relative path.
fn validate_existing_components(root: &Path, relative: &Path) -> Result<(), NoteManagementError> {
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
fn resolve_parent_page_folder(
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
fn resolve_existing_folder(root: &Path, relative: &Path) -> Result<PathBuf, NoteManagementError> {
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
fn io_error(path: &Path, source: io::Error) -> NoteManagementError {
    NoteManagementError::Io {
        path: path.to_path_buf(),
        source,
    }
}

/// Fails with [`NoteManagementError::AlreadyExists`] when any entry occupies `target`.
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
    use super::{
        DeletedFile, DeletedPage, NoteManagementError, NotebookError, Page, create_folder,
        create_note, create_note_at_path, create_untitled_note, delete_page, move_page,
        next_unnamed_base, page_base_from_content, page_content_path, page_display_title,
        page_is_within, remap_base_path, remap_content_path, rename_page, restore_deleted_page,
        scan_notebook, slugify_title,
    };
    use crate::note::load_note;
    use crate::test_support::TempDir;
    use chrono::{DateTime, FixedOffset};
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::fs::symlink;
    use std::path::{Path, PathBuf};

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    fn page(name: &str, base: &str, has_content_file: bool, subpages: Vec<Page>) -> Page {
        Page {
            name: name.to_owned(),
            base_path: PathBuf::from(base),
            has_content_file,
            subpages,
        }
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
    fn path_helpers_round_trip_and_remap_subtrees() {
        assert_eq!(
            page_content_path(Path::new("Projects/Plan")),
            PathBuf::from("Projects/Plan.md")
        );
        assert_eq!(
            page_base_from_content(Path::new("Projects/Plan.md")),
            Some(PathBuf::from("Projects/Plan"))
        );
        assert!(page_is_within(
            Path::new("Projects/2026"),
            Path::new("Projects")
        ));
        assert!(!page_is_within(
            Path::new("Projects2"),
            Path::new("Projects")
        ));
        assert_eq!(
            remap_base_path(
                Path::new("Projects/Plan"),
                Path::new("Projects"),
                Path::new("Work")
            ),
            Some(PathBuf::from("Work/Plan"))
        );
        assert_eq!(
            remap_content_path(
                Path::new("Projects/Plan.md"),
                Path::new("Projects"),
                Path::new("Work")
            ),
            Some(PathBuf::from("Work/Plan.md"))
        );
        assert_eq!(
            remap_content_path(
                Path::new("Other.md"),
                Path::new("Projects"),
                Path::new("Work")
            ),
            None
        );
    }

    #[test]
    fn scanner_merges_folder_and_sibling_file_into_one_page() {
        let temp = TempDir::new("pages-merge");
        temp.write("Projects.md", "# Projects");
        temp.write("Projects/Plan.md", "# Plan");
        temp.write("Projects/2026/Q1.md", "# Q1");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(notebook.root, fs::canonicalize(temp.path()).unwrap());
        let expected = page(
            "Projects",
            "Projects",
            true,
            vec![page("Plan", "Projects/Plan", true, Vec::new())],
        );
        assert_eq!(notebook.pages.len(), 1);
        assert_eq!(notebook.pages[0].name, "Projects");
        assert!(notebook.pages[0].has_content_file);
        assert_eq!(
            notebook.pages[0].subpages,
            vec![
                page(
                    "2026",
                    "Projects/2026",
                    false,
                    vec![page("Q1", "Projects/2026/Q1", true, vec![])]
                ),
                page("Plan", "Projects/Plan", true, vec![]),
            ]
        );
        assert_eq!(expected.subpages.len(), 1);
    }

    #[test]
    fn scanner_emits_implicit_directory_pages_and_ignores_other_entries() {
        let temp = TempDir::new("pages-ignore");
        temp.write("Visible.md", "note");
        temp.write("notes.txt", "ignored");
        temp.write(".hidden.md", "ignored");
        temp.write(".hidden/Secret.md", "ignored");
        temp.write("Assets/Logo.png", "ignored");
        temp.mkdir("Archive");
        let external = TempDir::new("external");
        external.write("Outside.md", "outside");
        symlink(
            external.path().join("Outside.md"),
            temp.path().join("Linked.md"),
        )
        .unwrap();
        symlink(external.path(), temp.path().join("LinkedFolder")).unwrap();

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(
            notebook.pages,
            vec![
                page("Archive", "Archive", false, Vec::new()),
                page("Assets", "Assets", false, Vec::new()),
                page("Visible", "Visible", true, Vec::new()),
            ]
        );
        assert_eq!(notebook.note_paths(), vec![PathBuf::from("Visible.md")]);
    }

    #[test]
    fn pages_sort_case_insensitively_at_every_level() {
        let temp = TempDir::new("pages-order");
        temp.write("beta.md", "b");
        temp.write("Alpha.md", "a");
        temp.write("zebra/Note.md", "z");
        temp.write("Apple/Note.md", "a");
        temp.write("beta/Note.md", "b");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        let names: Vec<&str> = notebook
            .pages
            .iter()
            .map(|entry| entry.name.as_str())
            .collect();
        assert_eq!(names, vec!["Alpha", "Apple", "beta", "zebra"]);
        let beta = &notebook.pages[2];
        assert!(beta.has_content_file);
        assert_eq!(beta.subpages[0].name, "Note");
    }

    #[test]
    fn empty_notebook_has_no_pages_but_implicit_folder_has_page() {
        let temp = TempDir::new("pages-empty");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(!notebook.has_pages());
        assert_eq!(notebook.pages, Vec::<Page>::new());
        let temp_implicit = TempDir::new("pages-implicit");
        temp_implicit.mkdir("Empty");
        let notebook = scan_notebook(temp_implicit.path()).expect("scan succeeds");
        assert!(notebook.has_pages());
        assert_eq!(
            notebook.find_page(Path::new("Empty")),
            Some(&page("Empty", "Empty", false, vec![]))
        );
    }

    #[test]
    fn missing_unreadable_roots_and_nested_directories_error() {
        let temp = TempDir::new("pages-errors");
        let missing = temp.path().join("missing");
        assert!(matches!(
            scan_notebook(&missing).expect_err("missing"),
            NotebookError::Io { .. }
        ));
        let locked = temp.path().join("locked");
        fs::create_dir(&locked).unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
        let result = scan_notebook(&locked);
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(matches!(
            result.expect_err("unreadable"),
            NotebookError::Io { .. }
        ));
    }

    #[test]
    fn slugify_title_matches_contract() {
        assert_eq!(slugify_title("My First Note!"), "my-first-note");
        assert_eq!(slugify_title("Café / Déjà Vu"), "café-déjà-vu");
        assert_eq!(slugify_title("!!!"), "note");
        assert_eq!(slugify_title("A/B\\C"), "a-b-c");
    }

    #[test]
    fn display_title_and_unnamed_allocator_follow_contract() {
        assert_eq!(
            page_display_title("My Page", Path::new("my-page")),
            "My Page"
        );
        assert_eq!(
            page_display_title("", Path::new("Projects/unnamed-page-3")),
            "Unnamed Page 3"
        );
        assert_eq!(page_display_title("", Path::new("Projects")), "Projects");
        assert_eq!(
            page_display_title("", Path::new("unnamed-page-0")),
            "unnamed-page-0"
        );

        let temp = TempDir::new("pages-unnamed-allocate");
        let root_base = Path::new("");
        assert_eq!(
            next_unnamed_base(temp.path(), root_base, None).unwrap(),
            PathBuf::from("unnamed-page-1")
        );
        temp.write("unnamed-page-1.md", "");
        temp.mkdir("unnamed-page-2");
        assert_eq!(
            next_unnamed_base(temp.path(), root_base, None).unwrap(),
            PathBuf::from("unnamed-page-3")
        );
        fs::remove_file(temp.path().join("unnamed-page-1.md")).unwrap();
        assert_eq!(
            next_unnamed_base(temp.path(), root_base, None).unwrap(),
            PathBuf::from("unnamed-page-1")
        );
        temp.write("unnamed-page-1.md", "");
        assert_eq!(
            next_unnamed_base(temp.path(), root_base, Some(Path::new("unnamed-page-2"))).unwrap(),
            PathBuf::from("unnamed-page-2")
        );
        temp.mkdir("Parent");
        assert_eq!(
            next_unnamed_base(temp.path(), Path::new("Parent"), None).unwrap(),
            PathBuf::from("Parent/unnamed-page-1")
        );
    }

    #[test]
    fn create_untitled_note_allocates_per_folder_and_omits_title() {
        let temp = TempDir::new("pages-untitled-create");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let first = create_untitled_note(temp.path(), Path::new(""), now).expect("first untitled");
        assert_eq!(first, PathBuf::from("unnamed-page-1.md"));
        let loaded = load_note(&temp.path().join(&first)).unwrap();
        assert_eq!(loaded.title, "");
        assert_eq!(loaded.body, "");
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert!(!loaded.metadata.contains_key("title"));

        let second =
            create_untitled_note(temp.path(), Path::new(""), now).expect("second untitled");
        assert_eq!(second, PathBuf::from("unnamed-page-2.md"));

        temp.mkdir("Projects");
        let child =
            create_untitled_note(temp.path(), Path::new("Projects"), now).expect("child untitled");
        assert_eq!(child, PathBuf::from("Projects/unnamed-page-1.md"));
        assert!(matches!(
            create_untitled_note(temp.path(), Path::new("Missing"), now)
                .expect_err("missing parent"),
            NoteManagementError::SectionNotFound { .. }
        ));
    }

    #[test]
    fn rename_to_empty_title_uses_placeholder_and_preserves_metadata() {
        let temp = TempDir::new("pages-rename-untitled");
        write_managed_note(&temp, "Projects.md", "Projects", "Root body");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan body");
        temp.write("ref.md", "See [Projects](Projects.md)");
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let changed =
            rename_page(temp.path(), Path::new("Projects"), "", now).expect("clear title");
        assert_eq!(changed.old_base, PathBuf::from("Projects"));
        assert_eq!(changed.new_base, PathBuf::from("unnamed-page-1"));
        assert!(temp.path().join("unnamed-page-1.md").is_file());
        assert!(temp.path().join("unnamed-page-1/Plan.md").is_file());
        assert!(!temp.path().join("Projects.md").exists());
        let root_note = load_note(&temp.path().join("unnamed-page-1.md")).unwrap();
        assert_eq!(root_note.title, "");
        assert_eq!(root_note.body, "Root body");
        assert_eq!(root_note.updated, now);
        assert!(!root_note.metadata.contains_key("title"));
        assert_eq!(
            root_note.metadata.get("tags"),
            serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
                .unwrap()
                .get("tags")
        );
        assert_eq!(
            load_note(&temp.path().join("ref.md")).unwrap().body,
            "See [Projects](unnamed-page-1.md)"
        );

        let again = rename_page(temp.path(), Path::new("unnamed-page-1"), "", now)
            .expect("already untitled");
        assert_eq!(again.new_base, PathBuf::from("unnamed-page-1"));
        assert!(temp.path().join("unnamed-page-1.md").is_file());

        temp.write("taken.md", "keep");
        assert!(matches!(
            rename_page(temp.path(), Path::new("unnamed-page-1"), "Taken", now)
                .expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(temp.path().join("unnamed-page-1/Plan.md").is_file());
    }

    #[test]
    fn create_note_and_folder_create_pages_and_reject_collisions() {
        let temp = TempDir::new("pages-create");
        temp.mkdir("Projects");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let created = create_note(temp.path(), Path::new(""), "My First Note!", now)
            .expect("create root note");
        assert_eq!(created, PathBuf::from("my-first-note.md"));
        let loaded = load_note(&temp.path().join(&created)).unwrap();
        assert_eq!(loaded.title, "My First Note!");
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert_eq!(loaded.body, "");

        let nested = create_note(
            temp.path(),
            Path::new("Projects"),
            "Areas/Home/My Plan",
            now,
        )
        .expect("create nested note");
        assert_eq!(nested, PathBuf::from("Projects/areas/home/my-plan.md"));
        assert!(temp.path().join("Projects/areas/home/my-plan.md").is_file());
        let notebook = scan_notebook(temp.path()).unwrap();
        assert!(notebook.find_page(Path::new("Projects/areas")).is_some());
        assert!(
            !notebook
                .find_page(Path::new("Projects/areas"))
                .unwrap()
                .has_content_file
        );

        let folder = create_folder(temp.path(), Path::new("Projects"), "Archive/2026")
            .expect("create folder");
        assert_eq!(folder, PathBuf::from("Projects/archive/2026"));
        assert!(temp.path().join(&folder).is_dir());
        assert!(!temp.path().join("Projects/archive/2026.md").exists());
        assert!(matches!(
            create_folder(temp.path(), Path::new("Projects"), "Archive/2026")
                .expect_err("folder collision"),
            NoteManagementError::AlreadyExists
        ));

        temp.write("existing.md", "keep");
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "Existing", now).expect_err("file collision"),
            NoteManagementError::AlreadyExists
        ));
        temp.mkdir("implicit");
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "Implicit", now)
                .expect_err("implicit page collision"),
            NoteManagementError::AlreadyExists
        ));
        temp.write("only-content.md", "content");
        assert!(matches!(
            create_folder(temp.path(), Path::new(""), "Only Content")
                .expect_err("content page collision"),
            NoteManagementError::AlreadyExists
        ));
        assert_eq!(
            fs::read_to_string(temp.path().join("existing.md")).unwrap(),
            "keep"
        );
    }

    #[test]
    fn create_note_uses_content_only_parent_page_and_creates_its_folder() {
        let temp = TempDir::new("pages-content-parent");
        temp.write("Projects.md", "content");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let created =
            create_note(temp.path(), Path::new("Projects"), "Plan", now).expect("create subpage");
        assert_eq!(created, PathBuf::from("Projects/plan.md"));
        assert!(temp.path().join("Projects").is_dir());
        assert!(matches!(
            create_note(temp.path(), Path::new("Missing"), "Plan", now)
                .expect_err("missing parent"),
            NoteManagementError::SectionNotFound { .. }
        ));
        assert!(matches!(
            create_note(temp.path(), Path::new("../outside"), "Plan", now).expect_err("escape"),
            NoteManagementError::InvalidPath { .. }
        ));
        assert!(matches!(
            create_note(temp.path(), Path::new(""), "   ", now).expect_err("empty"),
            NoteManagementError::EmptyTitle
        ));
        let long_component = "a".repeat(300);
        assert!(matches!(
            create_folder(
                temp.path(),
                Path::new(""),
                &format!("Parent/{long_component}")
            )
            .expect_err("long name"),
            NoteManagementError::Io { .. }
        ));
        assert!(!temp.path().join("parent").exists());
    }

    #[test]
    fn rename_page_updates_title_and_moves_subtree() {
        let temp = TempDir::new("pages-rename");
        write_managed_note(&temp, "Projects.md", "Projects", "Root body");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan body");
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let changed =
            rename_page(temp.path(), Path::new("Projects"), "Work", now).expect("rename succeeds");
        assert_eq!(changed.old_base, PathBuf::from("Projects"));
        assert_eq!(changed.new_base, PathBuf::from("work"));
        assert!(!temp.path().join("Projects.md").exists());
        assert!(!temp.path().join("Projects").exists());
        let root = load_note(&temp.path().join("work.md")).unwrap();
        assert_eq!(root.title, "Work");
        assert_eq!(root.body, "Root body");
        let child = load_note(&temp.path().join("work/Plan.md")).unwrap();
        assert_eq!(child.title, "Plan");
        assert_eq!(child.body, "Plan body");
        assert_eq!(
            root.metadata.get("tags"),
            serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
                .unwrap()
                .get("tags")
        );
    }

    #[test]
    fn rename_implicit_page_keeps_it_implicit_and_rejects_collision() {
        let temp = TempDir::new("pages-rename-implicit");
        temp.mkdir("Archive");
        temp.write("Archive/Old.md", "child");
        let changed = rename_page(
            temp.path(),
            Path::new("Archive"),
            "Old",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("rename implicit");
        assert_eq!(changed.new_base, PathBuf::from("old"));
        assert!(!temp.path().join("old.md").exists());
        assert!(temp.path().join("old/Old.md").is_file());
        temp.write("taken.md", "keep");
        assert!(matches!(
            rename_page(
                temp.path(),
                Path::new("old"),
                "Taken",
                timestamp("2026-12-14T12:00:00+00:00"),
            )
            .expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(temp.path().join("old/Old.md").is_file());
        assert_eq!(
            fs::read_to_string(temp.path().join("taken.md")).unwrap(),
            "keep"
        );
    }

    #[test]
    fn move_page_moves_subtree_and_rejects_descendant_and_collision() {
        let temp = TempDir::new("pages-move");
        temp.mkdir("Destination");
        temp.mkdir("Destination/Child");
        write_managed_note(&temp, "Projects.md", "Projects", "Root");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let moved = move_page(
            temp.path(),
            Path::new("Projects"),
            Path::new("Destination"),
            now,
        )
        .expect("move succeeds");
        assert_eq!(moved.new_base, PathBuf::from("Destination/Projects"));
        assert!(!temp.path().join("Projects.md").exists());
        assert!(!temp.path().join("Projects").exists());
        assert!(temp.path().join("Destination/Projects.md").is_file());
        assert!(temp.path().join("Destination/Projects/Plan.md").is_file());
        temp.write("Destination/Projects/Child.md", "child");

        assert!(matches!(
            move_page(
                temp.path(),
                Path::new("Destination/Projects"),
                Path::new("Destination/Projects/Child"),
                now,
            )
            .expect_err("descendant"),
            NoteManagementError::MoveIntoDescendant
        ));
        temp.write("Destination/Taken.md", "taken");
        assert!(matches!(
            move_page(
                temp.path(),
                Path::new("Destination/Projects"),
                Path::new("Destination"),
                now,
            )
            .expect_err("move same parent"), // same location check fires first only if same name? destination/Taken different
            NoteManagementError::AlreadyExists | NoteManagementError::SameLocation
        ));
    }

    #[test]
    fn move_page_to_content_only_page_creates_destination_folder() {
        let temp = TempDir::new("pages-move-content-parent");
        temp.write("Parent.md", "parent");
        write_managed_note(&temp, "Plan.md", "Plan", "body");
        let moved = move_page(
            temp.path(),
            Path::new("Plan"),
            Path::new("Parent"),
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect("move into content-only page");
        assert_eq!(moved.new_base, PathBuf::from("Parent/Plan"));
        assert!(temp.path().join("Parent/Plan.md").is_file());
    }

    #[test]
    fn move_rolls_back_staged_items_when_destination_cannot_be_written() {
        let temp = TempDir::new("pages-move-rollback");
        temp.mkdir("Locked");
        write_managed_note(&temp, "Projects.md", "Projects", "Root");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
        let locked = temp.path().join("Locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
        let result = move_page(
            temp.path(),
            Path::new("Projects"),
            Path::new("Locked"),
            timestamp("2026-12-14T12:00:00+00:00"),
        );
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(matches!(
            result.expect_err("write fails"),
            NoteManagementError::Io { .. }
        ));
        assert_eq!(
            load_note(&temp.path().join("Projects.md")).unwrap().body,
            "Root"
        );
        assert_eq!(
            load_note(&temp.path().join("Projects/Plan.md"))
                .unwrap()
                .body,
            "Plan"
        );
        assert!(!temp.path().join("Locked/Projects.md").exists());
        assert!(!temp.path().join("Locked/Projects").exists());
    }

    #[test]
    fn delete_failure_restores_content_and_keeps_subtree() {
        let temp = TempDir::new("pages-delete-failure");
        temp.mkdir("Projects");
        write_managed_note(&temp, "Projects.md", "Projects", "Root");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
        let folder = temp.path().join("Projects");
        fs::set_permissions(&folder, fs::Permissions::from_mode(0o555)).unwrap();
        let result = delete_page(temp.path(), Path::new("Projects"));
        fs::set_permissions(&folder, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(matches!(
            result.expect_err("delete fails"),
            NoteManagementError::Io { .. }
        ));
        assert_eq!(
            load_note(&temp.path().join("Projects.md")).unwrap().body,
            "Root"
        );
        assert_eq!(
            load_note(&temp.path().join("Projects/Plan.md"))
                .unwrap()
                .body,
            "Plan"
        );
    }

    #[test]
    fn delete_and_restore_page_subtree_with_conflict_and_unsupported_entry() {
        let temp = TempDir::new("pages-delete");
        write_managed_note(&temp, "Projects.md", "Projects", "Root");
        write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
        let root_before = fs::read(temp.path().join("Projects.md")).unwrap();
        let plan_before = fs::read(temp.path().join("Projects/Plan.md")).unwrap();
        let deleted = delete_page(temp.path(), Path::new("Projects")).expect("delete");
        assert_eq!(deleted.base_path, PathBuf::from("Projects"));
        assert_eq!(deleted.content_bytes, Some(root_before.clone()));
        assert_eq!(
            deleted.files,
            vec![DeletedFile {
                relative_path: PathBuf::from("Projects/Plan.md"),
                bytes: plan_before.clone(),
            }]
        );
        assert!(deleted.directories.contains(&PathBuf::from("Projects")));
        assert!(!temp.path().join("Projects.md").exists());
        assert!(!temp.path().join("Projects").exists());
        let restored = restore_deleted_page(temp.path(), &deleted).expect("restore");
        assert_eq!(restored, PathBuf::from("Projects"));
        assert_eq!(
            fs::read(temp.path().join("Projects.md")).unwrap(),
            root_before
        );
        assert_eq!(
            fs::read(temp.path().join("Projects/Plan.md")).unwrap(),
            plan_before
        );

        let deleted_again = delete_page(temp.path(), Path::new("Projects")).expect("delete again");
        temp.write("Projects.md", "occupied");
        assert!(matches!(
            restore_deleted_page(temp.path(), &deleted_again).expect_err("conflict"),
            NoteManagementError::AlreadyExists
        ));
        assert_eq!(
            fs::read_to_string(temp.path().join("Projects.md")).unwrap(),
            "occupied"
        );

        let temp_unsupported = TempDir::new("pages-delete-symlink");
        temp_unsupported.mkdir("Unsafe");
        let external = TempDir::new("external-unsafe");
        external.write("Outside.md", "keep");
        symlink(external.path(), temp_unsupported.path().join("Unsafe/link")).unwrap();
        assert!(matches!(
            delete_page(temp_unsupported.path(), Path::new("Unsafe")).expect_err("symlink"),
            NoteManagementError::UnsupportedEntry { .. }
        ));
        assert!(temp_unsupported.path().join("Unsafe/link").exists());
    }

    #[test]
    fn rename_and_move_rewrite_links_and_report_failures() {
        let temp = TempDir::new("pages-links");
        temp.mkdir("locked");
        write_managed_note(&temp, "projects.md", "Projects", "Root");
        write_managed_note(&temp, "projects/plan.md", "Plan", "Plan");
        temp.write(
            "a.md",
            "See [Root](projects.md) and [Plan](projects/plan.md)",
        );
        temp.write("locked/ref.md", "See [Root](../projects.md)");
        let locked = temp.path().join("locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let change =
            rename_page(temp.path(), Path::new("projects"), "Work", now).expect("rename succeeds");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(change.new_base, PathBuf::from("work"));
        assert_eq!(change.rewrite_errors.len(), 1);
        assert_eq!(
            change.rewrite_errors[0].note_path,
            PathBuf::from("locked/ref.md")
        );
        assert_eq!(
            load_note(&temp.path().join("a.md")).unwrap().body,
            "See [Root](work.md) and [Plan](work/plan.md)"
        );
        assert_eq!(
            load_note(&temp.path().join("locked/ref.md")).unwrap().body,
            "See [Root](../projects.md)"
        );
    }

    #[test]
    fn create_note_at_path_creates_folders_and_rejects_collisions() {
        let temp = TempDir::new("pages-create-path");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let created = create_note_at_path(
            temp.path(),
            Path::new("Journal/2026/12/2026-12-14.md"),
            "2026-12-14",
            now,
        )
        .expect("create");
        assert_eq!(created, PathBuf::from("Journal/2026/12/2026-12-14.md"));
        assert!(temp.path().join("Journal/2026/12/2026-12-14.md").is_file());
        temp.write("existing.md", "keep");
        temp.mkdir("implicit");
        for path in [
            Path::new("../escape.md"),
            Path::new("/absolute/note.md"),
            Path::new(".hidden/note.md"),
            Path::new("notes.txt"),
        ] {
            assert!(matches!(
                create_note_at_path(temp.path(), path, "Title", now).expect_err("invalid"),
                NoteManagementError::InvalidPath { .. }
            ));
        }
        assert!(matches!(
            create_note_at_path(temp.path(), Path::new("existing.md"), "Title", now)
                .expect_err("collision"),
            NoteManagementError::AlreadyExists
        ));
        assert!(matches!(
            create_note_at_path(temp.path(), Path::new("implicit.md"), "Title", now)
                .expect_err("implicit collision"),
            NoteManagementError::AlreadyExists
        ));
        let cleanup_temp = TempDir::new("pages-create-path-cleanup");
        let long_component = "a".repeat(300);
        let relative = PathBuf::from(format!("Journal/{long_component}/note.md"));
        assert!(matches!(
            create_note_at_path(cleanup_temp.path(), &relative, "Note", now).expect_err("long"),
            NoteManagementError::Io { .. }
        ));
        assert!(!cleanup_temp.path().join("Journal").exists());
    }

    #[test]
    fn restore_rejects_invalid_snapshot_paths() {
        let temp = TempDir::new("pages-restore-security");
        let snapshot = DeletedPage {
            base_path: PathBuf::from("../evil"),
            content_bytes: Some(b"evil".to_vec()),
            directories: Vec::new(),
            files: Vec::new(),
        };
        assert!(matches!(
            restore_deleted_page(temp.path(), &snapshot).expect_err("unsafe"),
            NoteManagementError::InvalidPath { .. }
        ));
    }
}
