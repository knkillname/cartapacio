//! Notebook scanning and safe page, folder, and note management.
//!
//! A notebook is an ordinary folder whose non-hidden, marker-valid `.md` files
//! define pages. A page `X` stores content in sibling `X.md` and owns folder
//! `X/` as its bundle of subpages and assets. Intermediate directories that
//! contain descendant pages without a sibling `.md` file appear as pending
//! pages, while asset-only folders are transparent or unmanaged. Mutation
//! operations validate relative paths, reject hidden components, symlinks, and
//! escapes, and keep complete page bundles together for rename, move, delete,
//! undo, and internal link rewriting.

use std::ffi::{OsStr, OsString};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::document::note::{HeaderInspection, NoteError, inspect_note_file_header, load_note};
use crate::i18n::{t, tf};
use crate::notebook::links::LinkRewriteError;

use self::config::folder_path_is_ignored;
use self::paths::io_error;

pub mod config;
pub mod initial_page;
pub mod journal;
pub mod links;
pub mod resources;
pub mod settings;
pub mod tasks;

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

    /// Reports whether this page is pending because its content file is absent.
    #[must_use]
    pub const fn is_pending(&self) -> bool {
        !self.has_content_file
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

/// Structured reason a notebook path was rejected before a mutation.
///
/// Presentation code maps these variants to complete localized messages instead
/// of concatenating English reason fragments in the domain.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PathProblem {
    /// The path was absolute instead of notebook-relative.
    Absolute(PathBuf),
    /// A path component was hidden.
    Hidden(PathBuf),
    /// A path contained a non-normal component such as `..`.
    InvalidComponent(PathBuf),
    /// A page base path was empty.
    EmptyPage,
    /// A note path had no final file name.
    NoteMissingFileName(PathBuf),
    /// A note path did not use the `.md` extension.
    NotMarkdown(PathBuf),
    /// A path component was a symlink.
    Symlink(PathBuf),
    /// A parent page's sibling note was not marker-valid.
    ParentNotNote(PathBuf),
    /// A parent page's sibling note was not a readable note file.
    ParentInvalid(PathBuf),
    /// A journal path existed but was not a marker-valid note.
    JournalNotNote(PathBuf),
    /// A journal path existed but was not a regular file.
    JournalNotRegularFile(PathBuf),
    /// A folder path did not resolve to a real directory.
    NotRealFolder(PathBuf),
    /// A page path had no final page name.
    MissingPageName(PathBuf),
    /// A page folder path was not a directory.
    PageFolderNotDirectory(PathBuf),
    /// A parent folder path was not a real directory.
    ParentNotRealFolder(PathBuf),
    /// A page bundle directory was a symlink.
    PageBundleSymlink(PathBuf),
    /// A page bundle path was not a directory.
    PageBundleNotDirectory(PathBuf),
    /// A page content path was not a regular file.
    PageContentNotRegularFile(PathBuf),
    /// A destination folder was not a real directory.
    DestinationNotRealFolder(PathBuf),
    /// A selected resource source was not a regular file.
    ResourceSourceNotRegularFile(PathBuf),
    /// A selected resource source had no file name.
    ResourceSourceMissingFileName(PathBuf),
    /// A resource source had a hidden name.
    HiddenResource(PathBuf),
    /// A resource bundle path was empty.
    ResourcePathEmpty,
    /// A resource path was not a regular file.
    ResourceNotRegularFile(PathBuf),
    /// A resource rename target was empty.
    ResourceNameEmpty,
}

impl fmt::Display for PathProblem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Absolute(path) => write!(f, "path must be relative: {}", path.display()),
            Self::Hidden(path) => write!(f, "hidden path is not allowed: {}", path.display()),
            Self::InvalidComponent(path) => {
                write!(f, "invalid path component: {}", path.display())
            }
            Self::EmptyPage => write!(f, "page path cannot be empty"),
            Self::NoteMissingFileName(path) => {
                write!(f, "note path has no file name: {}", path.display())
            }
            Self::NotMarkdown(path) => {
                write!(f, "note must be a .md file: {}", path.display())
            }
            Self::Symlink(path) => write!(f, "symlink is not allowed: {}", path.display()),
            Self::ParentNotNote(path) => {
                write!(
                    f,
                    "parent page content is not a Cartapacio note: {}",
                    path.display()
                )
            }
            Self::ParentInvalid(path) => {
                write!(f, "parent page content is invalid: {}", path.display())
            }
            Self::JournalNotNote(path) => {
                write!(
                    f,
                    "journal path is not a Cartapacio note: {}",
                    path.display()
                )
            }
            Self::JournalNotRegularFile(path) => {
                write!(f, "journal path is not a regular file: {}", path.display())
            }
            Self::NotRealFolder(path) => {
                write!(f, "path is not a real folder: {}", path.display())
            }
            Self::MissingPageName(path) => {
                write!(f, "missing page name: {}", path.display())
            }
            Self::PageFolderNotDirectory(path) => {
                write!(f, "page folder is not a directory: {}", path.display())
            }
            Self::ParentNotRealFolder(path) => {
                write!(f, "parent path is not a real folder: {}", path.display())
            }
            Self::PageBundleSymlink(path) => {
                write!(f, "page bundle is a symlink: {}", path.display())
            }
            Self::PageBundleNotDirectory(path) => {
                write!(f, "page bundle is not a directory: {}", path.display())
            }
            Self::PageContentNotRegularFile(path) => {
                write!(f, "page content is not a regular file: {}", path.display())
            }
            Self::DestinationNotRealFolder(path) => {
                write!(f, "destination is not a real folder: {}", path.display())
            }
            Self::ResourceSourceNotRegularFile(path) => {
                write!(
                    f,
                    "resource source is not a regular file: {}",
                    path.display()
                )
            }
            Self::ResourceSourceMissingFileName(path) => {
                write!(f, "resource source has no file name: {}", path.display())
            }
            Self::HiddenResource(path) => {
                write!(
                    f,
                    "hidden resource names are not allowed: {}",
                    path.display()
                )
            }
            Self::ResourcePathEmpty => write!(f, "resource path cannot be empty"),
            Self::ResourceNotRegularFile(path) => {
                write!(f, "resource is not a regular file: {}", path.display())
            }
            Self::ResourceNameEmpty => write!(f, "resource name cannot be empty"),
        }
    }
}

/// Errors returned by notebook page and folder management operations.
#[derive(Debug, thiserror::Error)]
pub enum NoteManagementError {
    /// A path is syntactically invalid, hidden, a symlink, or escapes the root.
    #[error("invalid path: {problem}")]
    InvalidPath {
        /// Structured reason why the path was rejected.
        problem: PathProblem,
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

    /// Returns the top-level page base that matches the notebook folder name.
    ///
    /// The exact folder name is preferred, then the slugified folder name, then
    /// any top-level page whose own name slugifies to the same value. This
    /// matches both manually named pages and pages created through the
    /// application's slugged creation flow, including implicit directory pages.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::path::PathBuf;
    ///
    /// use cartapacio::notebook::{Notebook, Page};
    ///
    /// let notebook = Notebook {
    ///     root: PathBuf::from("/tmp/My Notebook"),
    ///     pages: vec![Page {
    ///         name: "my-notebook".to_owned(),
    ///         base_path: PathBuf::from("my-notebook"),
    ///         has_content_file: true,
    ///         subpages: Vec::new(),
    ///     }],
    /// };
    /// assert_eq!(
    ///     notebook.initial_page_base(),
    ///     Some(PathBuf::from("my-notebook"))
    /// );
    /// ```
    #[must_use]
    pub fn initial_page_base(&self) -> Option<PathBuf> {
        let folder_name = self.root.file_name()?.to_string_lossy();
        let exact = Path::new(folder_name.as_ref());
        let slug = slugify_title(&folder_name);
        self.pages
            .iter()
            .find(|page| page.base_path.as_path() == exact)
            .or_else(|| {
                self.pages
                    .iter()
                    .find(|page| page.base_path.as_path() == Path::new(&slug))
            })
            .or_else(|| {
                self.pages
                    .iter()
                    .find(|page| slugify_title(&page.name) == slug)
            })
            .map(|page| page.base_path.clone())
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
    scan_notebook_with_ignored(root, &[])
}

/// Scans a notebook root while excluding ignored folders and their content.
///
/// Each ignored folder path is relative to the notebook root. The folder, its
/// sibling page content file when present, and its entire subtree are omitted
/// from the returned page tree without touching files on disk.
///
/// # Errors
///
/// Returns an error when the root, or any nested non-hidden directory that is
/// not ignored, cannot be read.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::scan_notebook_with_ignored;
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-ignored-scan-example-{}",
///     std::process::id()
/// ));
/// fs::create_dir_all(root.join("Archive")).unwrap();
/// let header = "---\nmime: application/x-cartapacio-note\n";
/// fs::write(root.join("Archive.md"), format!("{header}---\n# Archive\n")).unwrap();
/// fs::write(root.join("Archive/Old.md"), format!("{header}---\n# Old\n")).unwrap();
/// fs::write(root.join("Home.md"), format!("{header}---\n# Home\n")).unwrap();
/// let notebook = scan_notebook_with_ignored(&root, &[PathBuf::from("Archive")]).unwrap();
/// assert_eq!(notebook.pages.len(), 1);
/// assert_eq!(notebook.pages[0].base_path, Path::new("Home"));
/// assert!(root.join("Archive/Old.md").is_file());
/// let _ = fs::remove_dir_all(root);
/// ```
pub fn scan_notebook_with_ignored(
    root: &Path,
    ignored_folders: &[PathBuf],
) -> Result<Notebook, NotebookError> {
    let canonical_root = fs::canonicalize(root).map_err(|source| NotebookError::Io {
        path: root.to_path_buf(),
        source,
    })?;
    let mut pages = Vec::new();
    scan_directory(&canonical_root, Path::new(""), ignored_folders, &mut pages)?;
    sort_pages(&mut pages);
    Ok(Notebook {
        root: canonical_root,
        pages,
    })
}

/// Recursively scans one directory for marker-valid pages and their bundles.
///
/// Only non-hidden, non-symlink, marker-valid `.md` files define pages. A
/// sibling folder with descendant pages attaches to its same-named page; if no
/// marker-valid sibling file exists, a folder containing pages becomes a
/// pending page. Folders containing no pages at any depth are asset-only and
/// transparent, so they never create phantom pages. Ignored folders and their
/// sibling content files are excluded without touching disk.
fn scan_directory(
    directory: &Path,
    relative: &Path,
    ignored_folders: &[PathBuf],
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
            if folder_path_is_ignored(&relative_path, ignored_folders) {
                continue;
            }
            directories.push((name, relative_path));
        } else if file_type.is_file()
            && entry_path.extension() == Some(OsStr::new("md"))
            && let Some(stem) = entry_path.file_stem()
        {
            let base_path = page_base_from_content(&relative_path);
            if base_path
                .as_deref()
                .is_some_and(|base| folder_path_is_ignored(base, ignored_folders))
            {
                continue;
            }
            let is_note = matches!(
                inspect_note_file_header(&entry_path),
                Ok(HeaderInspection::Note(_))
            );
            if is_note {
                markdown_files.push((stem.to_os_string(), relative_path));
            }
        }
    }

    let mut matched_files = vec![false; markdown_files.len()];
    for (dir_name, base_path) in directories {
        let mut subpages = Vec::new();
        scan_directory(
            &directory.join(&dir_name),
            &base_path,
            ignored_folders,
            &mut subpages,
        )?;
        sort_pages(&mut subpages);
        let content_index = markdown_files
            .iter()
            .enumerate()
            .find_map(|(index, (stem, _))| {
                (stem == &dir_name && !matched_files[index]).then_some(index)
            });
        if let Some(index) = content_index {
            matched_files[index] = true;
            pages.push(Page {
                name: dir_name.to_string_lossy().into_owned(),
                base_path,
                has_content_file: true,
                subpages,
            });
        } else if !subpages.is_empty() {
            pages.push(Page {
                name: dir_name.to_string_lossy().into_owned(),
                base_path,
                has_content_file: false,
                subpages,
            });
        }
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
    let name = base_path
        .file_name()
        .map_or_else(|| t("Untitled"), |name| name.to_string_lossy().into_owned());
    unnamed_page_number(&name).map_or(name, |number| tf("Unnamed Page %1$d", &[&number]))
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

mod manage;
mod paths;
#[cfg(test)]
mod tests;

pub use manage::{
    create_folder, create_note, create_note_at_path, create_note_at_path_with_template,
    create_note_with_template, create_untitled_note, create_untitled_note_with_template,
    delete_page, materialize_draft_note, materialize_note_file, move_page, move_page_with_ignored,
    rename_page, rename_page_with_ignored, restore_deleted_page,
};
