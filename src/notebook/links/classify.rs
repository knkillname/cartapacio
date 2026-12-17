//! Unified link classification for rendering, activation, and backlinks.
//!
//! One classifier decides both the presentation state shown in Read view and
//! the action taken when a link is activated. It distinguishes marker-valid
//! pages, pending directory pages, missing `.md` drafts, assets (including
//! non-marker Markdown files), external URIs, and broken destinations such as
//! escaping, ignored, symlinked, unsupported, or missing asset targets.

use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};

use crate::document::note::{HeaderInspection, inspect_note_file_header};
use crate::i18n::t;
use crate::notebook::config::{content_path_is_ignored, folder_path_is_ignored};
use crate::notebook::{page_base_from_content, page_content_path};

use super::{is_external_scheme, is_real_directory, scheme_of};

/// Presentation state of a link in Read view.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinkPresentation {
    /// The destination is an existing page, existing asset, or valid external URI.
    Available,
    /// The destination is unresolved, missing, escaping, ignored, or unsafe.
    Broken(BrokenLinkReason),
}

/// Why a link is presented as broken and why activation shows an error.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrokenLinkReason {
    /// A pending directory page exists and activation opens its Edit draft.
    PendingPage,
    /// A safe internal `.md` destination does not exist and opens a draft.
    MissingPage,
    /// A missing relative non-Markdown asset or directory target.
    MissingAsset,
    /// The destination lies inside an ignored folder.
    Ignored,
    /// The destination escapes the notebook root or is absolute.
    Escaping,
    /// The destination crosses a symlink and is not loaded or opened.
    Symlink,
    /// The destination uses an unsupported scheme, fragment, or query form.
    Unsupported,
}

impl BrokenLinkReason {
    /// Returns a concise user-facing description for tooltips and toasts.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::notebook::links::{BrokenLinkReason, LinkPresentation};
    ///
    /// assert_eq!(BrokenLinkReason::MissingAsset.message(), "Link target not found");
    /// assert_eq!(
    ///     LinkPresentation::Broken(BrokenLinkReason::Escaping),
    ///     LinkPresentation::Broken(BrokenLinkReason::Escaping)
    /// );
    /// ```
    #[must_use]
    pub fn message(self) -> String {
        match self {
            Self::PendingPage | Self::MissingPage => t("Open draft"),
            Self::MissingAsset => t("Link target not found"),
            Self::Ignored => t("Link target is in an ignored folder"),
            Self::Escaping => t("Link target escapes the notebook"),
            Self::Symlink => t("Link target is unsafe"),
            Self::Unsupported => t("Unsupported link"),
        }
    }
}

/// Action to take when a classified link is activated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkAction {
    /// Open an existing marker-valid page in Read view.
    OpenPage {
        /// Notebook-relative content path of the page.
        relative_path: PathBuf,
    },
    /// Open a pending directory-backed page in Edit view as a draft.
    OpenPendingPage {
        /// Notebook-relative `.md` content path to materialize on save.
        content_path: PathBuf,
    },
    /// Open a missing `.md` destination in Edit view as a draft.
    OpenMissingPage {
        /// Notebook-relative `.md` content path to materialize on save.
        content_path: PathBuf,
    },
    /// Open an existing non-note asset with the operating system handler.
    OpenAsset {
        /// Notebook-relative path of the asset.
        relative_path: PathBuf,
    },
    /// Open an external URI with the operating system handler.
    OpenExternal(String),
    /// Show a broken-link error and keep the current page open.
    ShowError,
}

/// Classification of one Markdown link destination.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkResolution {
    /// Presentation state shown by Read view.
    pub presentation: LinkPresentation,
    /// Action taken when the link is activated.
    pub action: LinkAction,
}

impl LinkResolution {
    /// Reports whether the destination is an available link.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::notebook::links::{LinkAction, LinkPresentation, LinkResolution};
    ///
    /// let resolution = LinkResolution {
    ///     presentation: LinkPresentation::Available,
    ///     action: LinkAction::OpenExternal("https://example.com".to_owned()),
    /// };
    /// assert!(resolution.is_available());
    /// ```
    #[must_use]
    pub const fn is_available(&self) -> bool {
        matches!(self.presentation, LinkPresentation::Available)
    }

    /// Returns the broken reason when the destination is not available.
    #[must_use]
    pub const fn broken_reason(&self) -> Option<BrokenLinkReason> {
        match self.presentation {
            LinkPresentation::Available => None,
            LinkPresentation::Broken(reason) => Some(reason),
        }
    }
}

/// Classifies a Markdown destination once for rendering and activation.
///
/// External `http`, `https`, and `mailto` links are available. Safe relative
/// paths resolve lexically against `current_note_rel`; ignored folders,
/// escaping paths, symlink crossings, and unsupported schemes are broken.
/// Existing marker-valid `.md` files open as pages, existing non-note files
/// (including Markdown without the Cartapacio marker) open as assets with the
/// system handler, pending directories open as drafts, missing `.md` paths open
/// as drafts, and missing non-Markdown assets are broken errors.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::Path;
///
/// use cartapacio::notebook::links::{
///     BrokenLinkReason, LinkAction, LinkPresentation, classify_link,
/// };
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-classify-{}",
///     std::process::id()
/// ));
/// fs::create_dir_all(root.join("Projects")).unwrap();
/// fs::write(
///     root.join("Projects.md"),
///     "---\nmime: application/x-cartapacio-note\n---\n# Projects\n",
/// ).unwrap();
/// let page = classify_link(&root, Path::new("Home.md"), "Projects.md", &[]);
/// assert_eq!(page.presentation, LinkPresentation::Available);
/// assert!(matches!(page.action, LinkAction::OpenPage { .. }));
/// let draft = classify_link(&root, Path::new("Home.md"), "New.md", &[]);
/// assert_eq!(
///     draft.presentation,
///     LinkPresentation::Broken(BrokenLinkReason::MissingPage)
/// );
/// assert!(matches!(draft.action, LinkAction::OpenMissingPage { .. }));
/// let _ = fs::remove_dir_all(&root);
/// ```
#[must_use]
pub fn classify_link(
    root: &Path,
    current_note_rel: &Path,
    destination: &str,
    ignored_folders: &[PathBuf],
) -> LinkResolution {
    if let Some(scheme) = scheme_of(destination) {
        return if is_external_scheme(scheme) {
            LinkResolution {
                presentation: LinkPresentation::Available,
                action: LinkAction::OpenExternal(destination.to_owned()),
            }
        } else {
            broken(BrokenLinkReason::Unsupported)
        };
    }
    let relative_path = match resolve_relative_target(current_note_rel, destination) {
        Ok(Some(path)) => path,
        Ok(None) => return broken(BrokenLinkReason::Unsupported),
        Err(()) => return broken(BrokenLinkReason::Escaping),
    };
    if folder_path_is_ignored(&relative_path, ignored_folders)
        || content_path_is_ignored(&relative_path, ignored_folders)
    {
        return broken(BrokenLinkReason::Ignored);
    }
    if path_crosses_symlink(root, &relative_path) {
        return broken(BrokenLinkReason::Symlink);
    }
    let is_markdown = relative_path.extension() == Some(OsStr::new("md"));
    match super::existing_path_metadata(root, &relative_path) {
        Some(metadata) if metadata.is_file() => {
            if is_markdown
                && matches!(
                    inspect_note_file_header(&root.join(&relative_path)),
                    Ok(HeaderInspection::Note(_))
                )
            {
                LinkResolution {
                    presentation: LinkPresentation::Available,
                    action: LinkAction::OpenPage { relative_path },
                }
            } else {
                LinkResolution {
                    presentation: LinkPresentation::Available,
                    action: LinkAction::OpenAsset { relative_path },
                }
            }
        }
        Some(metadata) if metadata.is_dir() => broken(BrokenLinkReason::MissingAsset),
        _ if is_markdown => {
            let pending = page_base_from_content(&relative_path).is_some_and(|base| {
                is_real_directory(root, &base)
                    && directory_has_cartapacio_page(root, &base, ignored_folders)
            });
            if pending {
                LinkResolution {
                    presentation: LinkPresentation::Broken(BrokenLinkReason::PendingPage),
                    action: LinkAction::OpenPendingPage {
                        content_path: relative_path,
                    },
                }
            } else {
                LinkResolution {
                    presentation: LinkPresentation::Broken(BrokenLinkReason::MissingPage),
                    action: LinkAction::OpenMissingPage {
                        content_path: relative_path,
                    },
                }
            }
        }
        _ => broken(BrokenLinkReason::MissingAsset),
    }
}

/// Builds a broken resolution with an error action.
const fn broken(reason: BrokenLinkReason) -> LinkResolution {
    LinkResolution {
        presentation: LinkPresentation::Broken(reason),
        action: LinkAction::ShowError,
    }
}

/// Resolves any safe relative destination lexically against the current note.
///
/// Returns `Ok(None)` for fragment, query, or empty destinations treated as
/// unsupported, and `Err(())` when the destination escapes the notebook.
fn resolve_relative_target(
    current_note_rel: &Path,
    destination: &str,
) -> Result<Option<PathBuf>, ()> {
    if destination.is_empty() || destination.contains('#') || destination.contains('?') {
        return Ok(None);
    }
    if Path::new(destination).is_absolute() {
        return Err(());
    }
    let base = current_note_rel.parent().unwrap_or_else(|| Path::new(""));
    let mut components: Vec<std::ffi::OsString> = base
        .components()
        .filter_map(|component| match component {
            std::path::Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    for component in Path::new(destination).components() {
        match component {
            std::path::Component::Normal(name) => components.push(name.to_os_string()),
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                if components.pop().is_none() {
                    return Err(());
                }
            }
            std::path::Component::RootDir | std::path::Component::Prefix(_) => return Err(()),
        }
    }
    if components.is_empty() {
        return Ok(None);
    }
    let mut relative = PathBuf::new();
    for component in components {
        relative.push(component);
    }
    Ok(Some(relative))
}

/// Reports whether any existing component along a relative path is a symlink.
fn path_crosses_symlink(root: &Path, relative: &Path) -> bool {
    let mut current = root.to_path_buf();
    for component in relative.components() {
        let std::path::Component::Normal(name) = component else {
            continue;
        };
        current.push(name);
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.file_type().is_symlink() => return true,
            Ok(_) => {}
            Err(_) => break,
        }
    }
    false
}

/// Reports whether a directory contains any descendant marker-valid page.
fn directory_has_cartapacio_page(
    root: &Path,
    relative_dir: &Path,
    ignored_folders: &[PathBuf],
) -> bool {
    let directory = root.join(relative_dir);
    let Ok(entries) = fs::read_dir(&directory) else {
        return false;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        let child = relative_dir.join(&name);
        if folder_path_is_ignored(&child, ignored_folders) {
            continue;
        }
        if file_type.is_dir() {
            if directory_has_cartapacio_page(root, &child, ignored_folders) {
                return true;
            }
        } else if file_type.is_file()
            && entry.path().extension() == Some(OsStr::new("md"))
            && matches!(
                inspect_note_file_header(&entry.path()),
                Ok(HeaderInspection::Note(_))
            )
        {
            return true;
        }
    }
    false
}

/// Returns the `.md` content path for a pending page target.
#[must_use]
pub fn pending_content_path(base_path: &Path) -> PathBuf {
    page_content_path(base_path)
}
