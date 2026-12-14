use std::ffi::{OsStr, OsString};
use std::fs;
use std::ops::Range;
use std::path::{Component, Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::markdown::{Block, Inline, parse_markdown};
use crate::note::{load_note, save_note};
use crate::notebook::{Notebook, scan_notebook};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkTarget {
    Internal { relative_path: PathBuf },
    External(String),
    Unsupported,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum LinkError {
    #[error("link target is missing")]
    Missing,
    #[error("link target escapes the notebook")]
    EscapesNotebook,
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct NavigationHistory {
    entries: Vec<PathBuf>,
    index: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkRewriteError {
    pub note_path: PathBuf,
    pub message: String,
}

/// Resolves a Markdown destination relative to the current note.
///
/// # Errors
///
/// Returns an error when an internal note link is missing or escapes the notebook root.
pub fn resolve_link(
    root: &Path,
    current_note_rel: &Path,
    destination: &str,
) -> Result<LinkTarget, LinkError> {
    if let Some(scheme) = scheme_of(destination) {
        return if is_external_scheme(scheme) {
            Ok(LinkTarget::External(destination.to_owned()))
        } else {
            Ok(LinkTarget::Unsupported)
        };
    }
    let Some(relative_path) = resolve_lexical_target(current_note_rel, destination)? else {
        return Ok(LinkTarget::Unsupported);
    };
    let full_path = root.join(&relative_path);
    match fs::symlink_metadata(&full_path) {
        Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => {
            Ok(LinkTarget::Internal { relative_path })
        }
        _ => Err(LinkError::Missing),
    }
}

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

fn scheme_of(destination: &str) -> Option<&str> {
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

fn is_external_scheme(scheme: &str) -> bool {
    matches!(
        scheme.to_ascii_lowercase().as_str(),
        "http" | "https" | "mailto"
    )
}

fn normal_components(path: &Path) -> Vec<String> {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect()
}

fn resolve_lexical_target(
    current_note_rel: &Path,
    destination: &str,
) -> Result<Option<PathBuf>, LinkError> {
    if destination.is_empty() || destination.contains('#') || destination.contains('?') {
        return Ok(None);
    }
    if Path::new(destination).is_absolute() {
        return Err(LinkError::EscapesNotebook);
    }
    if Path::new(destination).extension() != Some(OsStr::new("md")) {
        return Ok(None);
    }

    let base = current_note_rel.parent().unwrap_or_else(|| Path::new(""));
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
                if components.pop().is_none() {
                    return Err(LinkError::EscapesNotebook);
                }
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(LinkError::EscapesNotebook);
            }
        }
    }
    let mut relative_path = PathBuf::new();
    for component in components {
        relative_path.push(component);
    }
    if relative_path.extension() != Some(OsStr::new("md")) {
        return Ok(None);
    }
    Ok(Some(relative_path))
}

impl NavigationHistory {
    #[must_use]
    pub const fn len(&self) -> usize {
        self.entries.len()
    }

    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    #[must_use]
    pub const fn can_go_back(&self) -> bool {
        !self.entries.is_empty() && self.index > 0
    }

    #[must_use]
    pub const fn can_go_forward(&self) -> bool {
        !self.entries.is_empty() && self.index + 1 < self.entries.len()
    }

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

    #[must_use]
    pub fn peek_back(&self) -> Option<&Path> {
        if self.can_go_back() {
            self.entries.get(self.index - 1).map(PathBuf::as_path)
        } else {
            None
        }
    }

    #[must_use]
    pub fn peek_forward(&self) -> Option<&Path> {
        if self.can_go_forward() {
            self.entries.get(self.index + 1).map(PathBuf::as_path)
        } else {
            None
        }
    }

    pub fn back(&mut self) -> Option<PathBuf> {
        if !self.can_go_back() {
            return None;
        }
        self.index -= 1;
        self.entries.get(self.index).cloned()
    }

    pub fn forward(&mut self) -> Option<PathBuf> {
        if !self.can_go_forward() {
            return None;
        }
        self.index += 1;
        self.entries.get(self.index).cloned()
    }
}

#[must_use]
pub fn rewrite_links(
    root: &Path,
    old_rel: &Path,
    new_rel: &Path,
    now: DateTime<FixedOffset>,
) -> Vec<LinkRewriteError> {
    let Ok(notebook) = scan_notebook(root) else {
        return Vec::new();
    };
    let mut errors = Vec::new();
    for relative_path in collect_note_paths(&notebook) {
        if relative_path == old_rel || relative_path == new_rel {
            continue;
        }
        let full_path = root.join(&relative_path);
        let Ok(mut note) = load_note(&full_path) else {
            continue;
        };
        let rewrites = destination_rewrites(&note.body, &relative_path, old_rel, new_rel);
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

const MAX_HISTORY: usize = 50;

fn collect_note_paths(notebook: &Notebook) -> Vec<PathBuf> {
    let mut paths = notebook
        .notes
        .iter()
        .map(|note| note.relative_path.clone())
        .collect::<Vec<_>>();
    for section in &notebook.sections {
        collect_section_paths(section, &mut paths);
    }
    paths
}

fn collect_section_paths(section: &crate::notebook::Section, paths: &mut Vec<PathBuf>) {
    paths.extend(section.notes.iter().map(|note| note.relative_path.clone()));
    for child in &section.sections {
        collect_section_paths(child, paths);
    }
}

fn destination_rewrites(
    body: &str,
    note_rel: &Path,
    old_rel: &Path,
    new_rel: &Path,
) -> Vec<(Range<usize>, String)> {
    let document = parse_markdown(body);
    let mut links = Vec::new();
    collect_link_spans(&document.blocks, &mut links);
    let mut rewrites = Vec::new();
    for (destination, source_range) in links {
        let Ok(Some(resolved)) = resolve_lexical_target(note_rel, destination) else {
            continue;
        };
        if resolved != old_rel {
            continue;
        }
        let Some(range) = destination_range(body, source_range) else {
            continue;
        };
        rewrites.push((range, relative_link_path(note_rel, new_rel)));
    }
    rewrites
}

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
            Inline::Image { alt, .. } => collect_inline_spans(alt, links),
            Inline::Text(_)
            | Inline::Code(_)
            | Inline::SoftBreak
            | Inline::HardBreak
            | Inline::Html(_) => {}
        }
    }
}

fn destination_range(body: &str, source_range: Range<usize>) -> Option<Range<usize>> {
    let slice = body.get(source_range.clone())?;
    let bytes = slice.as_bytes();
    let after_label = label_end(bytes)?;
    if bytes.get(after_label) != Some(&b'(') {
        return None;
    }
    let start = skip_destination_whitespace(bytes, after_label + 1);
    let local = destination_subrange(bytes, start)?;
    Some(source_range.start + local.start..source_range.start + local.end)
}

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

const fn skip_destination_whitespace(bytes: &[u8], mut index: usize) -> usize {
    while index < bytes.len() && bytes[index].is_ascii_whitespace() {
        index += 1;
    }
    index
}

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
mod tests {
    use super::{
        LinkError, LinkRewriteError, LinkTarget, NavigationHistory, relative_link_path,
        resolve_link, rewrite_links,
    };
    use crate::note::load_note;
    use crate::test_support::TempDir;
    use chrono::{DateTime, FixedOffset};
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::{Path, PathBuf};

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    #[test]
    fn relative_links_resolve_from_the_current_note_folder() {
        let temp = TempDir::new("links-resolve");
        temp.write("other.md", "x");
        temp.write("parent.md", "x");
        temp.write("notes/a.md", "x");
        temp.write("notes/sibling.md", "x");
        let root = temp.path();

        assert_eq!(
            resolve_link(root, Path::new("a.md"), "other.md"),
            Ok(LinkTarget::Internal {
                relative_path: PathBuf::from("other.md"),
            })
        );
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "../parent.md"),
            Ok(LinkTarget::Internal {
                relative_path: PathBuf::from("parent.md"),
            })
        );
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "./sibling.md"),
            Ok(LinkTarget::Internal {
                relative_path: PathBuf::from("notes/sibling.md"),
            })
        );
    }

    #[test]
    fn missing_and_escaping_links_are_rejected() {
        let temp = TempDir::new("links-errors");
        temp.write("notes/a.md", "x");
        let root = temp.path();
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "missing.md"),
            Err(LinkError::Missing)
        );
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "../../escape.md"),
            Err(LinkError::EscapesNotebook)
        );
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "sub/../../../escape.md"),
            Err(LinkError::EscapesNotebook)
        );
        assert_eq!(
            resolve_link(root, Path::new("notes/a.md"), "/tmp/absolute.md"),
            Err(LinkError::EscapesNotebook)
        );
    }

    #[test]
    fn external_and_unsupported_links_are_classified() {
        let temp = TempDir::new("links-classify");
        temp.write("a.md", "x");
        let root = temp.path();
        assert_eq!(
            resolve_link(root, Path::new("a.md"), "https://example.com/page"),
            Ok(LinkTarget::External("https://example.com/page".to_owned()))
        );
        assert_eq!(
            resolve_link(root, Path::new("a.md"), "http://example.com"),
            Ok(LinkTarget::External("http://example.com".to_owned()))
        );
        assert_eq!(
            resolve_link(root, Path::new("a.md"), "mailto:user@example.com"),
            Ok(LinkTarget::External("mailto:user@example.com".to_owned()))
        );
        for destination in [
            "file:///tmp/note.md",
            "notes.txt",
            "other.md#heading",
            "#fragment",
            "",
            "ftp://example.com/file",
        ] {
            assert_eq!(
                resolve_link(root, Path::new("a.md"), destination),
                Ok(LinkTarget::Unsupported),
                "destination {destination:?}"
            );
        }
    }

    #[test]
    fn relative_link_path_recomputes_between_folders() {
        assert_eq!(
            relative_link_path(Path::new("a.md"), Path::new("beta.md")),
            "beta.md"
        );
        assert_eq!(
            relative_link_path(Path::new("notes/c.md"), Path::new("archive/b.md")),
            "../archive/b.md"
        );
        assert_eq!(
            relative_link_path(Path::new("notes/deep/c.md"), Path::new("b.md")),
            "../../b.md"
        );
        assert_eq!(
            relative_link_path(Path::new("a.md"), Path::new("archive/b.md")),
            "archive/b.md"
        );
    }

    #[test]
    fn history_tracks_back_forward_and_truncates_forward_entries() {
        let mut history = NavigationHistory::default();
        assert!(history.is_empty());
        assert_eq!(history.len(), 0);
        assert!(!history.can_go_back());
        assert!(!history.can_go_forward());
        assert_eq!(history.back(), None);
        assert_eq!(history.forward(), None);

        history.push(PathBuf::from("a.md"));
        assert_eq!(history.len(), 1);
        assert!(!history.can_go_back());
        assert!(!history.can_go_forward());

        history.push(PathBuf::from("b.md"));
        assert!(history.can_go_back());
        assert!(!history.can_go_forward());
        assert_eq!(history.peek_back(), Some(Path::new("a.md")));
        assert_eq!(history.peek_forward(), None);
        assert_eq!(history.back(), Some(PathBuf::from("a.md")));
        assert!(!history.can_go_back());
        assert!(history.can_go_forward());
        assert_eq!(history.peek_back(), None);
        assert_eq!(history.peek_forward(), Some(Path::new("b.md")));
        assert_eq!(history.forward(), Some(PathBuf::from("b.md")));
        assert_eq!(history.back(), Some(PathBuf::from("a.md")));

        history.push(PathBuf::from("c.md"));
        assert!(!history.can_go_forward());
        assert_eq!(history.forward(), None);
        assert_eq!(history.back(), Some(PathBuf::from("a.md")));
    }

    #[test]
    fn history_is_bounded() {
        let mut history = NavigationHistory::default();
        for index in 0..80 {
            history.push(PathBuf::from(format!("note-{index}.md")));
        }
        assert!(history.len() <= 50);
        let mut steps = 0;
        while history.back().is_some() {
            steps += 1;
            assert!(steps <= 50);
        }
    }

    #[test]
    fn rewrite_updates_only_matching_link_destinations_and_preserves_body_bytes() {
        let temp = TempDir::new("links-rewrite");
        temp.write("b.md", "target");
        let source_body = "Before [B](b.md \"Note B\") middle [Ext](https://example.com) [B2](<./b.md>) [Missing](missing.md) SomePageName after\n\n```md\n[B](b.md)\n```\n";
        temp.write(
            "a.md",
            &format!(
                "---\ntitle: A\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\n---\n{source_body}"
            ),
        );
        let now = timestamp("2026-12-14T12:00:00+00:00");
        let errors = rewrite_links(temp.path(), Path::new("b.md"), Path::new("beta.md"), now);
        assert_eq!(errors, Vec::new());

        let rewritten = load_note(&temp.path().join("a.md")).expect("load rewritten");
        assert_eq!(
            rewritten.body,
            "Before [B](beta.md \"Note B\") middle [Ext](https://example.com) [B2](<beta.md>) [Missing](missing.md) SomePageName after\n\n```md\n[B](b.md)\n```\n"
        );
        assert_eq!(rewritten.updated, now);
        assert_eq!(rewritten.created, timestamp("2026-01-01T00:00:00+00:00"));
        assert_eq!(
            rewritten.metadata.get("tags"),
            serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
                .unwrap()
                .get("tags")
        );
    }

    #[test]
    fn rewrite_recomputes_relative_paths_from_nested_notes() {
        let temp = TempDir::new("links-rewrite-nested");
        temp.write("b.md", "target");
        temp.write("notes/c.md", "See [B](../b.md \"B\") and [Other](d.md)\n");
        temp.write("notes/d.md", "other");
        let errors = rewrite_links(
            temp.path(),
            Path::new("b.md"),
            Path::new("archive/b.md"),
            timestamp("2026-12-14T12:00:00+00:00"),
        );
        assert_eq!(errors, Vec::new());
        let rewritten = load_note(&temp.path().join("notes/c.md")).expect("load rewritten");
        assert_eq!(
            rewritten.body,
            "See [B](../archive/b.md \"B\") and [Other](d.md)\n"
        );
        let other = load_note(&temp.path().join("notes/d.md")).expect("load other");
        assert_eq!(other.body, "other");
    }

    #[test]
    fn rewrite_skips_the_renamed_or_moved_note() {
        let temp = TempDir::new("links-rewrite-self");
        temp.write("old.md", "[Self](old.md)");
        temp.write("new.md", "[Self](new.md)");
        let original = fs::read_to_string(temp.path().join("new.md")).unwrap();
        let errors = rewrite_links(
            temp.path(),
            Path::new("old.md"),
            Path::new("new.md"),
            timestamp("2026-12-14T12:00:00+00:00"),
        );
        assert_eq!(errors, Vec::new());
        assert_eq!(
            fs::read_to_string(temp.path().join("new.md")).unwrap(),
            original
        );
    }

    #[test]
    fn rewrite_reports_failing_note_and_leaves_it_unchanged() {
        let temp = TempDir::new("links-rewrite-fail");
        temp.write("b.md", "target");
        temp.write("ok.md", "[B](b.md)");
        temp.write("locked/ref.md", "[B](../b.md)");
        let locked_dir = temp.path().join("locked");
        fs::set_permissions(&locked_dir, fs::Permissions::from_mode(0o555)).unwrap();
        let before_locked = fs::read(temp.path().join("locked/ref.md")).unwrap();

        let errors = rewrite_links(
            temp.path(),
            Path::new("b.md"),
            Path::new("beta.md"),
            timestamp("2026-12-14T12:00:00+00:00"),
        );
        fs::set_permissions(&locked_dir, fs::Permissions::from_mode(0o755)).unwrap();

        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].note_path, PathBuf::from("locked/ref.md"));
        assert_ne!(errors[0].message, String::new());
        assert_eq!(
            fs::read(temp.path().join("locked/ref.md")).unwrap(),
            before_locked
        );
        let ok = load_note(&temp.path().join("ok.md")).unwrap();
        assert_eq!(ok.body, "[B](beta.md)");
    }

    #[test]
    fn link_rewrite_error_is_comparable() {
        let error = LinkRewriteError {
            note_path: PathBuf::from("a.md"),
            message: "failed".to_owned(),
        };
        assert_eq!(error.note_path, PathBuf::from("a.md"));
    }
}
