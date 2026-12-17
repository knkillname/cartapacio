//! Markdown link resolution, navigation history, and link rewriting.
//!
//! Internal destinations are resolved lexically relative to the current note
//! and must stay inside the notebook root; external schemes open through the
//! system handler, and unsupported targets are reported without failing.
//! Rewriting parses each note body, finds source ranges for link
//! destinations, and applies replacements from the end of the file backwards
//! so earlier byte offsets remain valid.

use std::ffi::OsString;
use std::fs;
use std::ops::Range;
use std::path::{Component, Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::document::markdown::{Block, Inline, parse_markdown};
use crate::document::note::{load_note, save_note};
use crate::notebook::{page_content_path, remap_content_path, scan_notebook_with_ignored};

mod classify;
pub use classify::{
    BrokenLinkReason, LinkAction, LinkPresentation, LinkResolution, classify_link,
    pending_content_path,
};

/// Classification of a Markdown link destination.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkTarget {
    /// An existing regular Markdown note inside the notebook.
    Internal {
        /// Target path relative to the notebook root.
        relative_path: PathBuf,
    },
    /// An external URI suitable for the system launcher.
    External(String),
    /// A destination that is not a supported note link or external URI.
    Unsupported,
}

/// Errors returned while resolving an internal Markdown link.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum LinkError {
    /// The resolved internal target is missing, not a file, or a symlink.
    #[error("link target is missing")]
    Missing,
    /// The destination escapes the notebook root or is absolute.
    #[error("link target escapes the notebook")]
    EscapesNotebook,
}

/// Back/forward navigation history for opened notes.
///
/// Stores up to `MAX_HISTORY` paths with a cursor pointing at the current
/// entry. Pushing after going back discards forward entries; pushing the
/// current path again keeps the existing stack.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct NavigationHistory {
    entries: Vec<PathBuf>,
    index: usize,
}

/// Failure to rewrite internal links in one note after a rename or move.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkRewriteError {
    /// Relative path of the note whose links could not be saved.
    pub note_path: PathBuf,
    /// Error message describing why the rewrite failed.
    pub message: String,
}

/// Resolves a Markdown destination relative to the current page.
///
/// Compatibility wrapper around [`classify_link`]. External `http`, `https`,
/// and `mailto` destinations return [`LinkTarget::External`]. Internal relative
/// destinations, including existing pages, pending or missing `.md` drafts,
/// and existing assets, return [`LinkTarget::Internal`] when safe. Escaping
/// paths return [`LinkError::EscapesNotebook`], ignored or missing targets and
/// symlinks return [`LinkError::Missing`], and unsupported schemes or forms
/// return [`LinkTarget::Unsupported`].
///
/// # Errors
///
/// Returns an error when an internal link escapes the notebook root or points
/// to an ignored, symlinked, or missing non-draft target.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::links::{LinkTarget, resolve_link};
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-doc-link-{}",
///     std::process::id()
/// ));
/// fs::create_dir_all(&root).unwrap();
/// fs::write(
///     root.join("target.md"),
///     "---\nmime: application/x-cartapacio-note\n---\n# Target\n",
/// ).unwrap();
///
/// let target = resolve_link(&root, Path::new("current.md"), "target.md").unwrap();
/// assert_eq!(
///     target,
///     LinkTarget::Internal {
///         relative_path: PathBuf::from("target.md"),
///     },
/// );
/// let _ = fs::remove_dir_all(&root);
/// ```
pub fn resolve_link(
    root: &Path,
    current_note_rel: &Path,
    destination: &str,
) -> Result<LinkTarget, LinkError> {
    resolve_link_with_ignored(root, current_note_rel, destination, &[])
}

/// Resolves a Markdown destination while treating ignored folders as missing.
///
/// Behaves like [`resolve_link`] using the shared classifier with
/// `ignored_folders`.
///
/// # Errors
///
/// Returns an error when an internal link is missing, ignored, or escapes the
/// notebook root.
pub fn resolve_link_with_ignored(
    root: &Path,
    current_note_rel: &Path,
    destination: &str,
    ignored_folders: &[PathBuf],
) -> Result<LinkTarget, LinkError> {
    let resolution = classify_link(root, current_note_rel, destination, ignored_folders);
    match resolution.action {
        LinkAction::OpenExternal(uri) => Ok(LinkTarget::External(uri)),
        LinkAction::OpenPage { relative_path } | LinkAction::OpenAsset { relative_path } => {
            Ok(LinkTarget::Internal { relative_path })
        }
        LinkAction::OpenPendingPage { content_path }
        | LinkAction::OpenMissingPage { content_path } => Ok(LinkTarget::Internal {
            relative_path: content_path,
        }),
        LinkAction::ShowError => match resolution.broken_reason() {
            Some(BrokenLinkReason::Escaping) => Err(LinkError::EscapesNotebook),
            Some(BrokenLinkReason::Unsupported) => Ok(LinkTarget::Unsupported),
            _ => Err(LinkError::Missing),
        },
    }
}

/// Reports whether a notebook-relative path resolves to a directory without symlinks.
pub(super) fn is_real_directory(root: &Path, relative: &Path) -> bool {
    existing_path_metadata(root, relative).is_some_and(|metadata| metadata.is_dir())
}

/// Walks a notebook-relative path checking every component is not a symlink.
pub(super) fn existing_path_metadata(root: &Path, relative: &Path) -> Option<fs::Metadata> {
    let mut current = root.to_path_buf();
    let components: Vec<_> = relative
        .components()
        .filter(|component| matches!(component, Component::Normal(_)))
        .collect();
    let mut metadata = None;
    for (index, component) in components.iter().enumerate() {
        let Component::Normal(name) = component else {
            continue;
        };
        current.push(name);
        let entry = fs::symlink_metadata(&current).ok()?;
        if entry.file_type().is_symlink() {
            return None;
        }
        let is_last = index + 1 == components.len();
        if !is_last && !entry.is_dir() {
            return None;
        }
        metadata = Some(entry);
    }
    metadata
}

/// Builds a forward-slash relative destination from one notebook-relative note path to another.
///
/// Shared directory prefixes are omitted and `..` segments climb from the
/// source note's parent directory to the target.
#[must_use]
pub fn relative_link_path(from_note_rel: &Path, target_rel: &Path) -> String {
    let from_components =
        normal_components(from_note_rel.parent().unwrap_or_else(|| Path::new("")));
    let target_components = normal_components(target_rel);
    let common = from_components
        .iter()
        .zip(&target_components)
        .take_while(|(left, right)| left == right)
        .count();
    let mut parts: Vec<String> =
        std::iter::repeat_n("..".to_owned(), from_components.len() - common).collect();
    parts.extend(target_components.into_iter().skip(common));
    parts.join("/")
}

/// Extracts a URI scheme following RFC 3986's `scheme:` shape, if present.
///
/// A destination with a colon whose prefix is not a valid scheme (for example
/// `notes/file:name.md`) is treated as a path rather than a URI.
pub(super) fn scheme_of(destination: &str) -> Option<&str> {
    let colon = destination.find(':')?;
    let scheme = &destination[..colon];
    let mut characters = scheme.chars();
    let first = characters.next()?;
    if !first.is_ascii_alphabetic() {
        return None;
    }
    if !characters
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '+' | '-' | '.'))
    {
        return None;
    }
    Some(scheme)
}

/// Returns whether a URI scheme is handled by the system's default launcher.
pub(super) fn is_external_scheme(scheme: &str) -> bool {
    matches!(
        scheme.to_ascii_lowercase().as_str(),
        "http" | "https" | "mailto"
    )
}

/// Extracts only normal path components as UTF-8-ish display strings.
///
/// Both inputs are validated notebook-relative paths, so dropping other
/// component kinds is safe and makes relative-path comparison simple.
fn normal_components(path: &Path) -> Vec<String> {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect()
}

impl NavigationHistory {
    /// Returns the number of stored history entries.
    #[must_use]
    pub const fn len(&self) -> usize {
        self.entries.len()
    }

    /// Returns whether the history contains no entries.
    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Returns whether a previous entry exists before the current position.
    #[must_use]
    pub const fn can_go_back(&self) -> bool {
        !self.entries.is_empty() && self.index > 0
    }

    /// Returns whether a later entry exists after the current position.
    #[must_use]
    pub const fn can_go_forward(&self) -> bool {
        !self.entries.is_empty() && self.index + 1 < self.entries.len()
    }

    /// Records a newly opened note, dropping forward history and old entries past the limit.
    pub fn push(&mut self, path: PathBuf) {
        if self.entries.is_empty() {
            self.entries.push(path);
            self.index = 0;
            return;
        }
        if self.entries.get(self.index) == Some(&path) {
            self.entries.truncate(self.index + 1);
            return;
        }
        self.entries.truncate(self.index + 1);
        if self.entries.len() >= MAX_HISTORY {
            let remove = self.entries.len() + 1 - MAX_HISTORY;
            self.entries.drain(0..remove);
            self.index = self.index.saturating_sub(remove);
        }
        self.entries.push(path);
        self.index = self.entries.len().saturating_sub(1);
    }

    /// Returns the previous entry without moving the cursor.
    #[must_use]
    pub fn peek_back(&self) -> Option<&Path> {
        if self.can_go_back() {
            self.entries.get(self.index - 1).map(PathBuf::as_path)
        } else {
            None
        }
    }

    /// Returns the next entry without moving the cursor.
    #[must_use]
    pub fn peek_forward(&self) -> Option<&Path> {
        if self.can_go_forward() {
            self.entries.get(self.index + 1).map(PathBuf::as_path)
        } else {
            None
        }
    }

    /// Moves the cursor one entry back and returns that path, if available.
    pub fn back(&mut self) -> Option<PathBuf> {
        if !self.can_go_back() {
            return None;
        }
        self.index -= 1;
        self.entries.get(self.index).cloned()
    }

    /// Moves the cursor one entry forward and returns that path, if available.
    pub fn forward(&mut self) -> Option<PathBuf> {
        if !self.can_go_forward() {
            return None;
        }
        self.index += 1;
        self.entries.get(self.index).cloned()
    }

    /// Remaps relative history entries that point into a moved page subtree.
    pub fn remap_for_page_move(&mut self, old_base: &Path, new_base: &Path) {
        for entry in &mut self.entries {
            if let Some(mapped) = remap_content_path(entry, old_base, new_base) {
                *entry = mapped;
            }
        }
    }

    /// Remaps absolute history entries rooted at `root` into a moved page subtree.
    pub fn remap_for_page_move_under_root(
        &mut self,
        root: &Path,
        old_base: &Path,
        new_base: &Path,
    ) {
        for entry in &mut self.entries {
            if let Ok(relative) = entry.strip_prefix(root)
                && let Some(mapped) = remap_content_path(relative, old_base, new_base)
            {
                *entry = root.join(mapped);
            }
        }
    }
}

/// Rewrites internal link and image destinations after a page subtree moves.
///
/// Scans the notebook fresh, processes every marker-valid note including the
/// moved page's own body and moved descendant pages, and rewrites relative
/// destinations that resolved to the old page content path or any file inside
/// the old page bundle folder to the corresponding new path. Unrelated links
/// are untouched; notes that cannot be read are skipped silently, and save
/// failures are collected as [`LinkRewriteError`] values so callers can report
/// them without failing the rename or move.
#[must_use]
pub fn rewrite_links(
    root: &Path,
    old_base: &Path,
    new_base: &Path,
    now: DateTime<FixedOffset>,
) -> Vec<LinkRewriteError> {
    rewrite_links_with_ignored(root, old_base, new_base, now, &[])
}

/// Rewrites page and bundle destinations while excluding configured ignored folders.
///
/// Behaves like [`rewrite_links`] but omits notes inside `ignored_folders`
/// from scanning and rewriting so ignored files remain untouched on disk.
#[must_use]
pub fn rewrite_links_with_ignored(
    root: &Path,
    old_base: &Path,
    new_base: &Path,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
) -> Vec<LinkRewriteError> {
    rewrite_matching_destinations(root, now, ignored_folders, |note_rel, destination| {
        let old_note_rel = remap_content_path(note_rel, new_base, old_base)
            .unwrap_or_else(|| note_rel.to_path_buf());
        let resolved = resolve_rewrite_target(&old_note_rel, destination)?;
        let mapped = map_moved_target(&resolved, old_base, new_base)?;
        Some(relative_link_path(note_rel, &mapped))
    })
}

/// Rewrites relative link and image destinations that point to a renamed asset.
///
/// Every marker-valid note is scanned, including the owning page body and any
/// other note referencing the asset. Only destinations resolving exactly to
/// `old_asset_rel` are rewritten to the new relative path; unrelated links stay
/// unchanged, and save failures are collected as [`LinkRewriteError`] values.
#[must_use]
pub fn rewrite_asset_links(
    root: &Path,
    old_asset_rel: &Path,
    new_asset_rel: &Path,
    now: DateTime<FixedOffset>,
) -> Vec<LinkRewriteError> {
    rewrite_asset_links_with_ignored(root, old_asset_rel, new_asset_rel, now, &[])
}

/// Rewrites renamed asset destinations while excluding configured ignored folders.
///
/// Behaves like [`rewrite_asset_links`] but neither scans nor rewrites notes
/// inside `ignored_folders`, keeping ignored files untouched on disk.
#[must_use]
pub fn rewrite_asset_links_with_ignored(
    root: &Path,
    old_asset_rel: &Path,
    new_asset_rel: &Path,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
) -> Vec<LinkRewriteError> {
    rewrite_matching_destinations(root, now, ignored_folders, |note_rel, destination| {
        let resolved = resolve_rewrite_target(note_rel, destination)?;
        (resolved == old_asset_rel).then(|| relative_link_path(note_rel, new_asset_rel))
    })
}

/// Applies a replacement callback across all link and image destinations in notes.
///
/// The callback receives the current note-relative path and destination text
/// and returns a replacement destination when the link matches. Destination
/// source ranges come from the shared Markdown parser and rewriting machinery
/// so links, images, labels, and unrelated body bytes stay consistent. Notes
/// inside `ignored_folders` are excluded from scanning and rewriting.
fn rewrite_matching_destinations<F>(
    root: &Path,
    now: DateTime<FixedOffset>,
    ignored_folders: &[PathBuf],
    mut replacement: F,
) -> Vec<LinkRewriteError>
where
    F: FnMut(&Path, &str) -> Option<String>,
{
    let Ok(notebook) = scan_notebook_with_ignored(root, ignored_folders) else {
        return Vec::new();
    };
    let mut errors = Vec::new();
    for relative_path in notebook.note_paths() {
        let full_path = root.join(&relative_path);
        let Ok(mut note) = load_note(&full_path) else {
            continue;
        };
        let rewrites = destination_rewrites(&note.body, &relative_path, &mut replacement);
        if rewrites.is_empty() {
            continue;
        }
        note.body = apply_rewrites(&note.body, rewrites);
        if let Err(error) = save_note(&full_path, &mut note, now) {
            errors.push(LinkRewriteError {
                note_path: relative_path,
                message: error.to_string(),
            });
        }
    }
    errors
}

/// Maps a resolved path inside the old page subtree to its new path.
fn map_moved_target(resolved: &Path, old_base: &Path, new_base: &Path) -> Option<PathBuf> {
    if resolved == page_content_path(old_base) {
        return Some(page_content_path(new_base));
    }
    let suffix = resolved.strip_prefix(old_base).ok()?;
    Some(if suffix.as_os_str().is_empty() {
        new_base.to_path_buf()
    } else {
        new_base.join(suffix)
    })
}

/// Resolves any safe relative destination lexically against a note path.
///
/// Returns `None` for external URIs, fragments, queries, empty destinations,
/// absolute paths, and paths that climb above the notebook root.
fn resolve_rewrite_target(note_rel: &Path, destination: &str) -> Option<PathBuf> {
    if destination.is_empty() || destination.contains('#') || destination.contains('?') {
        return None;
    }
    if scheme_of(destination).is_some() || Path::new(destination).is_absolute() {
        return None;
    }
    let base = note_rel.parent().unwrap_or_else(|| Path::new(""));
    let mut components: Vec<OsString> = base
        .components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_os_string()),
            _ => None,
        })
        .collect();
    for component in Path::new(destination).components() {
        match component {
            Component::Normal(name) => components.push(name.to_os_string()),
            Component::CurDir => {}
            Component::ParentDir => {
                components.pop()?;
            }
            Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if components.is_empty() {
        return None;
    }
    let mut relative = PathBuf::new();
    for component in components {
        relative.push(component);
    }
    Some(relative)
}

/// Maximum number of entries retained in a [`NavigationHistory`].
const MAX_HISTORY: usize = 50;

/// Computes byte-range replacements for matching destinations in one note.
fn destination_rewrites<F>(
    body: &str,
    note_rel: &Path,
    replacement: &mut F,
) -> Vec<(Range<usize>, String)>
where
    F: FnMut(&Path, &str) -> Option<String>,
{
    let document = parse_markdown(body);
    let mut links = Vec::new();
    collect_link_spans(&document.blocks, &mut links);
    let mut rewrites = Vec::new();
    for (destination, source_range) in links {
        let Some(new_destination) = replacement(note_rel, destination) else {
            continue;
        };
        if new_destination == destination {
            continue;
        }
        let Some(range) = destination_range(body, source_range) else {
            continue;
        };
        rewrites.push((range, new_destination));
    }
    rewrites
}

/// Recursively collects link destinations and source ranges from blocks.
fn collect_link_spans<'a>(blocks: &'a [Block], links: &mut Vec<(&'a str, Range<usize>)>) {
    for block in blocks {
        match block {
            Block::Heading { spans, .. } | Block::Paragraph(spans) => {
                collect_inline_spans(spans, links);
            }
            Block::List { items, .. } => {
                for item in items {
                    collect_link_spans(&item.blocks, links);
                }
            }
            Block::BlockQuote(blocks) => collect_link_spans(blocks, links),
            Block::CodeBlock { .. } | Block::ThematicBreak | Block::Html(_) => {}
        }
    }
}

/// Recursively collects links nested inside inline containers.
fn collect_inline_spans<'a>(inlines: &'a [Inline], links: &mut Vec<(&'a str, Range<usize>)>) {
    for inline in inlines {
        match inline {
            Inline::Link {
                label,
                destination,
                source_range,
                ..
            } => {
                links.push((destination.as_str(), source_range.clone()));
                collect_inline_spans(label, links);
            }
            Inline::Emphasis(children) | Inline::Strong(children) => {
                collect_inline_spans(children, links);
            }
            Inline::Image {
                alt,
                destination,
                source_range,
                ..
            } => {
                links.push((destination.as_str(), source_range.clone()));
                collect_inline_spans(alt, links);
            }
            Inline::Text(_)
            | Inline::Code(_)
            | Inline::TaskMarker(_)
            | Inline::Math { .. }
            | Inline::SoftBreak
            | Inline::HardBreak
            | Inline::Html(_) => {}
        }
    }
}

/// Locates the destination bytes inside an inline link's source markup.
///
/// `pulldown-cmark` reports the range of the full link syntax rather than the
/// destination itself, so the helper scans the label and `( ... )` wrapper
/// and returns an absolute byte range suitable for [`apply_rewrites`].
fn destination_range(body: &str, source_range: Range<usize>) -> Option<Range<usize>> {
    let slice = body.get(source_range.clone())?;
    let bytes = slice.as_bytes();
    let label_start = usize::from(bytes.first() == Some(&b'!'));
    let after_label = label_start + label_end(bytes.get(label_start..)?)?;
    if bytes.get(after_label) != Some(&b'(') {
        return None;
    }
    let start = skip_destination_whitespace(bytes, after_label + 1);
    let local = destination_subrange(bytes, start)?;
    Some(source_range.start + local.start..source_range.start + local.end)
}

/// Finds the byte index just after the matching `]` of a link label.
///
/// Tracks bracket depth and skips backslash-escaped bytes so nested brackets
/// in labels do not end the label early.
fn label_end(bytes: &[u8]) -> Option<usize> {
    if bytes.first() != Some(&b'[') {
        return None;
    }
    let mut index = 0;
    let mut depth = 0_usize;
    while index < bytes.len() {
        match bytes[index] {
            b'\\' => index += 2,
            b'[' => {
                depth += 1;
                index += 1;
            }
            b']' => {
                depth = depth.checked_sub(1)?;
                index += 1;
                if depth == 0 {
                    return Some(index);
                }
            }
            _ => index += 1,
        }
    }
    None
}

/// Advances past ASCII whitespace between `(` and the link destination.
const fn skip_destination_whitespace(bytes: &[u8], mut index: usize) -> usize {
    while index < bytes.len() && bytes[index].is_ascii_whitespace() {
        index += 1;
    }
    index
}

/// Selects angle-bracket or bare destination scanning based on the first byte.
fn destination_subrange(bytes: &[u8], start: usize) -> Option<Range<usize>> {
    if start >= bytes.len() {
        return None;
    }
    if bytes[start] == b'<' {
        angle_destination_range(bytes, start + 1)
    } else {
        bare_destination_range(bytes, start)
    }
}

/// Scans an angle-bracketed destination until an unescaped `>`.
const fn angle_destination_range(bytes: &[u8], start: usize) -> Option<Range<usize>> {
    let mut cursor = start;
    while cursor < bytes.len() {
        match bytes[cursor] {
            b'\\' => cursor += 2,
            b'>' => return Some(start..cursor),
            _ => cursor += 1,
        }
    }
    None
}

/// Scans a bare destination until whitespace or an unmatched closing parenthesis.
///
/// Balanced parentheses are valid inside destinations and are tracked by depth.
fn bare_destination_range(bytes: &[u8], start: usize) -> Option<Range<usize>> {
    let mut cursor = start;
    let mut parentheses = 0_usize;
    while cursor < bytes.len() {
        match bytes[cursor] {
            b'\\' => cursor += 2,
            b'(' => {
                parentheses += 1;
                cursor += 1;
            }
            b')' => {
                if parentheses == 0 {
                    break;
                }
                parentheses -= 1;
                cursor += 1;
            }
            byte if byte.is_ascii_whitespace() => break,
            _ => cursor += 1,
        }
    }
    (cursor > start).then_some(start..cursor)
}

/// Applies byte-range replacements from the highest offset downward.
///
/// Sorting backwards keeps earlier ranges valid as later text is replaced;
/// out-of-bounds ranges are ignored defensively rather than panicking.
fn apply_rewrites(body: &str, mut rewrites: Vec<(Range<usize>, String)>) -> String {
    rewrites.sort_by_key(|left| std::cmp::Reverse(left.0.start));
    let mut output = body.to_owned();
    for (range, replacement) in rewrites {
        if range.end <= output.len() && range.start <= range.end {
            output.replace_range(range, &replacement);
        }
    }
    output
}

#[cfg(test)]
mod tests;
