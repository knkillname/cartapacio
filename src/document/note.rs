//! Reading, parsing, serializing, and atomically saving Markdown note files.
//!
//! A note is a UTF-8 Markdown file with optional YAML front matter delimited
//! by `---` lines. The managed fields `title`, `created`, and `updated` are
//! interpreted while unknown YAML keys are preserved. An empty title is
//! omitted from serialized front matter. Plain Markdown files
//! without front matter receive fallback metadata rather than being rejected.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, FixedOffset, Local};
use serde_yaml_ng::{Mapping, Value};

/// A parsed Markdown note and its YAML metadata.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Note {
    /// Managed note title stored in YAML front matter; empty means untitled.
    pub title: String,
    /// Managed creation timestamp stored in RFC 3339 format.
    pub created: DateTime<FixedOffset>,
    /// Managed last-updated timestamp stored in RFC 3339 format.
    pub updated: DateTime<FixedOffset>,
    /// Markdown body after any front matter.
    pub body: String,
    /// Complete YAML mapping including preserved unknown metadata.
    pub metadata: Mapping,
}

/// Errors returned while reading, parsing, serializing, or saving a note.
#[derive(Debug, thiserror::Error)]
pub enum NoteError {
    /// A note file could not be read or its metadata could not be inspected.
    #[error("cannot read {path}: {source}")]
    Read {
        /// Path of the note that could not be read.
        path: PathBuf,
        /// Underlying filesystem error.
        #[source]
        source: io::Error,
    },
    /// A note file could not be written or atomically replaced.
    #[error("cannot write {path}: {source}")]
    Write {
        /// Path of the note that could not be written.
        path: PathBuf,
        /// Underlying filesystem error.
        #[source]
        source: io::Error,
    },
    /// The note file bytes are not valid UTF-8.
    #[error("note is not valid UTF-8")]
    InvalidUtf8(#[from] std::string::FromUtf8Error),
    /// YAML front matter failed to parse.
    #[error("malformed YAML front matter: {source}")]
    InvalidFrontMatter {
        /// Underlying YAML parser error.
        #[source]
        source: serde_yaml_ng::Error,
    },
    /// YAML front matter parsed successfully but was not a mapping.
    #[error("front matter must be a YAML mapping")]
    FrontMatterNotMapping,
    /// A managed YAML field has the wrong type.
    #[error("invalid managed field `{field}`")]
    InvalidManagedField {
        /// Name of the managed field with an unexpected type.
        field: &'static str,
    },
    /// A managed timestamp field is not valid RFC 3339.
    #[error("invalid RFC 3339 timestamp in `{field}`: {value}")]
    InvalidTimestamp {
        /// Name of the timestamp field.
        field: &'static str,
        /// Invalid raw field value.
        value: String,
    },
    /// YAML front matter could not be serialized.
    #[error("cannot serialize YAML front matter: {source}")]
    Serialize {
        /// Underlying YAML serializer error.
        #[source]
        source: serde_yaml_ng::Error,
    },
}

impl Note {
    /// Creates an empty note with managed timestamps set to `now`.
    #[must_use]
    pub fn new(title: &str, body: &str, now: DateTime<FixedOffset>) -> Self {
        Self {
            title: title.to_owned(),
            created: now,
            updated: now,
            body: body.to_owned(),
            metadata: Mapping::new(),
        }
    }

    /// Creates an in-memory draft for an implicit directory page.
    ///
    /// Draft timestamps are placeholders; [`save_new_note`] assigns the real
    /// managed `created` and `updated` timestamps on the first successful save.
    #[must_use]
    pub fn draft(title: &str, body: &str, now: DateTime<FixedOffset>) -> Self {
        Self::new(title, body, now)
    }

    /// Returns editable tags when `tags` is absent or a YAML string sequence.
    ///
    /// An absent key or an empty sequence yields an empty list. Any scalar,
    /// mapping, or sequence containing non-string values yields `None` so
    /// callers preserve the original metadata instead of overwriting it.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::document::note::Note;
    /// use chrono::DateTime;
    ///
    /// let now = DateTime::parse_from_rfc3339("2026-12-14T10:00:00+00:00").unwrap();
    /// let note = Note::new("Page", "", now);
    /// assert_eq!(note.tags(), Some(Vec::new()));
    /// ```
    #[must_use]
    pub fn tags(&self) -> Option<Vec<String>> {
        match self.metadata.get("tags") {
            None => Some(Vec::new()),
            Some(Value::Sequence(items)) => items
                .iter()
                .map(|item| match item {
                    Value::String(tag) => Some(tag.clone()),
                    _ => None,
                })
                .collect(),
            Some(_) => None,
        }
    }

    /// Replaces the editable `tags` sequence while preserving unexpected shapes.
    ///
    /// An empty list removes the `tags` key. Returns `false` without changing
    /// metadata when the existing value is not absent or a string sequence.
    ///
    /// # Examples
    ///
    /// ```
    /// use cartapacio::document::note::Note;
    /// use chrono::DateTime;
    ///
    /// let now = DateTime::parse_from_rfc3339("2026-12-14T10:00:00+00:00").unwrap();
    /// let mut note = Note::new("Page", "", now);
    /// assert!(note.set_tags(&["ideas".to_owned()]));
    /// assert_eq!(note.tags(), Some(vec!["ideas".to_owned()]));
    /// assert!(note.set_tags(&[]));
    /// assert_eq!(note.tags(), Some(Vec::new()));
    /// assert!(!note.metadata.contains_key("tags"));
    /// ```
    pub fn set_tags(&mut self, tags: &[String]) -> bool {
        if self.tags().is_none() {
            return false;
        }
        let key = Value::from("tags");
        if tags.is_empty() {
            self.metadata.remove(&key);
        } else {
            let values = tags
                .iter()
                .map(|tag| Value::from(tag.as_str()))
                .collect::<Vec<_>>();
            self.metadata.insert(key, Value::Sequence(values));
        }
        true
    }
}

/// Serializes a note with its managed YAML fields followed by its Markdown body.
///
/// Managed fields override any same-named entries in `note.metadata`, while
/// unknown fields are preserved. An empty `title` is omitted from front matter.
///
/// # Errors
///
/// Returns an error if the YAML front matter cannot be serialized.
///
/// # Examples
///
/// ```
/// use cartapacio::document::note::{Note, parse_note, serialize_note};
/// use chrono::DateTime;
///
/// let now = DateTime::parse_from_rfc3339("2026-12-14T10:00:00+00:00").unwrap();
/// let note = Note::new("Welcome", "# Hello\n", now);
/// let serialized = serialize_note(&note).unwrap();
/// assert!(serialized.contains("title: Welcome"));
/// let parsed = parse_note(&serialized, "Fallback", now, now).unwrap();
/// assert_eq!(parsed.title, "Welcome");
/// assert_eq!(parsed.body, "# Hello\n");
/// ```
pub fn serialize_note(note: &Note) -> Result<String, NoteError> {
    let metadata = managed_metadata(note);
    serialize_with_metadata(&metadata, &note.body)
}

/// Parses note contents, using fallback title and timestamps for plain or incomplete notes.
///
/// A missing closing front-matter delimiter is treated as plain Markdown body.
/// Malformed or non-mapping front matter is rejected.
///
/// # Errors
///
/// Returns an error when front matter is malformed, not a mapping, or has invalid managed fields.
pub fn parse_note(
    contents: &str,
    fallback_title: &str,
    fallback_created: DateTime<FixedOffset>,
    fallback_updated: DateTime<FixedOffset>,
) -> Result<Note, NoteError> {
    let Some((yaml, body)) = split_front_matter(contents) else {
        return Ok(Note {
            title: fallback_title.to_owned(),
            created: fallback_created,
            updated: fallback_updated,
            body: contents.to_owned(),
            metadata: Mapping::new(),
        });
    };
    let metadata = parse_metadata(yaml)?;
    let title = match metadata.get("title") {
        Some(Value::String(value)) => value.clone(),
        Some(_) => return Err(NoteError::InvalidManagedField { field: "title" }),
        None => fallback_title.to_owned(),
    };
    let created = parse_timestamp(&metadata, "created", fallback_created)?;
    let updated = parse_timestamp(&metadata, "updated", fallback_updated)?;
    Ok(Note {
        title,
        created,
        updated,
        body: body.to_owned(),
        metadata,
    })
}

/// Reads and parses a note file from disk.
///
/// Filesystem creation and modification times provide fallback timestamps and
/// the file stem provides the fallback title when front matter omits them.
///
/// # Errors
///
/// Returns an error when the file cannot be read, is not UTF-8, or has invalid front matter.
pub fn load_note(path: &Path) -> Result<Note, NoteError> {
    let bytes = fs::read(path).map_err(|source| NoteError::Read {
        path: path.to_path_buf(),
        source,
    })?;
    let contents = String::from_utf8(bytes)?;
    let metadata = fs::metadata(path).map_err(|source| NoteError::Read {
        path: path.to_path_buf(),
        source,
    })?;
    let modified = metadata.modified().map_err(|source| NoteError::Read {
        path: path.to_path_buf(),
        source,
    })?;
    let created = metadata.created().unwrap_or(modified);
    let fallback_title = path.file_stem().map_or_else(
        || "Untitled".to_owned(),
        |stem| {
            let stem = stem.to_string_lossy();
            if crate::notebook::unnamed_page_number(&stem).is_some() {
                String::new()
            } else {
                stem.into_owned()
            }
        },
    );
    parse_note(
        &contents,
        &fallback_title,
        to_fixed_offset(created),
        to_fixed_offset(modified),
    )
}

/// Writes a note file atomically without changing its timestamps.
///
/// The contents are written to a sibling temporary file and renamed into
/// place so a partial write cannot corrupt an existing note.
///
/// # Errors
///
/// Returns an error when the note cannot be serialized or the file cannot be written or renamed.
pub fn write_note_file(path: &Path, note: &Note) -> Result<(), NoteError> {
    let contents = serialize_note(note)?;
    atomic_write(path, contents.as_bytes())
}

/// Atomically creates a brand-new note file with managed timestamps set to `now`.
///
/// The path must not already exist, so first-saving an implicit draft never
/// overwrites an externally created note. On failure no target file is left.
///
/// # Errors
///
/// Returns an error when the target already exists, cannot be serialized, or cannot be written.
pub fn save_new_note(
    path: &Path,
    title: &str,
    body: &str,
    now: DateTime<FixedOffset>,
) -> Result<Note, NoteError> {
    let note = Note::new(title, body, now);
    save_new_note_file(path, &note)?;
    Ok(note)
}

/// Atomically creates a brand-new note file from an in-memory note.
///
/// The path must not already exist, so a first save never overwrites an
/// externally created note. All note metadata, including unknown fields and
/// tags, is serialized while preserving the note's timestamps.
///
/// # Errors
///
/// Returns an error when the target already exists, cannot be serialized, or cannot be written.
pub fn save_new_note_file(path: &Path, note: &Note) -> Result<(), NoteError> {
    match fs::symlink_metadata(path) {
        Ok(_) => {
            return Err(NoteError::Write {
                path: path.to_path_buf(),
                source: io::Error::new(io::ErrorKind::AlreadyExists, "note already exists"),
            });
        }
        Err(source) if source.kind() == io::ErrorKind::NotFound => {}
        Err(source) => {
            return Err(NoteError::Write {
                path: path.to_path_buf(),
                source,
            });
        }
    }
    write_note_file(path, note)
}

/// Updates the note timestamp and atomically saves it through a temporary file.
///
/// On success `note.updated` and `note.metadata` reflect the saved file. On
/// failure the on-disk and in-memory notes remain unchanged.
///
/// # Errors
///
/// Returns an error when the note cannot be serialized or the file cannot be written or renamed.
pub fn save_note(
    path: &Path,
    note: &mut Note,
    now: DateTime<FixedOffset>,
) -> Result<(), NoteError> {
    let previous_updated = note.updated;
    note.updated = now;
    let metadata = managed_metadata(note);
    let result = serialize_with_metadata(&metadata, &note.body)
        .and_then(|contents| atomic_write(path, contents.as_bytes()));
    match result {
        Ok(()) => {
            note.metadata = metadata;
            Ok(())
        }
        Err(error) => {
            note.updated = previous_updated;
            Err(error)
        }
    }
}

/// Splits a note into optional YAML front matter and body.
///
/// Front matter exists only when the first line is `---` and a later closing
/// `---` line follows. Offsets are accumulated from the original string so
/// the returned slices preserve the exact bytes after the delimiters.
fn split_front_matter(contents: &str) -> Option<(&str, &str)> {
    let mut lines = contents.split_inclusive('\n');
    let first = lines.next()?;
    if strip_line_ending(first) != "---" {
        return None;
    }
    let yaml_start = first.len();
    let mut offset = yaml_start;
    for line in lines {
        if strip_line_ending(line) == "---" {
            return Some((
                &contents[yaml_start..offset],
                &contents[offset + line.len()..],
            ));
        }
        offset += line.len();
    }
    None
}

/// Removes one trailing `\n` and optional `\r` from a line for delimiter comparison.
fn strip_line_ending(line: &str) -> &str {
    let line = line.strip_suffix('\n').unwrap_or(line);
    line.strip_suffix('\r').unwrap_or(line)
}

/// Parses YAML front matter into a mapping, treating blank or null YAML as empty.
fn parse_metadata(yaml: &str) -> Result<Mapping, NoteError> {
    if yaml.trim().is_empty() {
        return Ok(Mapping::new());
    }
    let value: Value =
        serde_yaml_ng::from_str(yaml).map_err(|source| NoteError::InvalidFrontMatter { source })?;
    match value {
        Value::Mapping(mapping) => Ok(mapping),
        Value::Null => Ok(Mapping::new()),
        _ => Err(NoteError::FrontMatterNotMapping),
    }
}

/// Reads an optional RFC 3339 timestamp field, using `fallback` when absent.
fn parse_timestamp(
    metadata: &Mapping,
    field: &'static str,
    fallback: DateTime<FixedOffset>,
) -> Result<DateTime<FixedOffset>, NoteError> {
    match metadata.get(field) {
        None => Ok(fallback),
        Some(Value::String(value)) => {
            DateTime::parse_from_rfc3339(value).map_err(|_| NoteError::InvalidTimestamp {
                field,
                value: value.clone(),
            })
        }
        Some(_) => Err(NoteError::InvalidManagedField { field }),
    }
}

/// Returns a copy of unknown metadata with managed fields overwritten from the note.
fn managed_metadata(note: &Note) -> Mapping {
    let mut mapping = note.metadata.clone();
    let title_key = Value::from("title");
    if note.title.is_empty() {
        mapping.remove(&title_key);
    } else {
        mapping.insert(title_key, Value::from(note.title.as_str()));
    }
    mapping.insert(
        Value::from("created"),
        Value::from(note.created.to_rfc3339()),
    );
    mapping.insert(
        Value::from("updated"),
        Value::from(note.updated.to_rfc3339()),
    );
    mapping
}

/// Encloses serialized YAML in front-matter delimiters followed by the body.
fn serialize_with_metadata(metadata: &Mapping, body: &str) -> Result<String, NoteError> {
    let yaml = serde_yaml_ng::to_string(&Value::Mapping(metadata.clone()))
        .map_err(|source| NoteError::Serialize { source })?;
    let mut output = String::with_capacity(yaml.len() + body.len() + 16);
    output.push_str("---\n");
    output.push_str(&yaml);
    if !yaml.ends_with('\n') {
        output.push('\n');
    }
    output.push_str("---\n");
    output.push_str(body);
    Ok(output)
}

/// Converts a filesystem timestamp into the local timezone with a fixed offset.
fn to_fixed_offset(time: std::time::SystemTime) -> DateTime<FixedOffset> {
    DateTime::<Local>::from(time).fixed_offset()
}

/// Writes `contents` to a sibling temporary file and renames it over `path`.
///
/// Temporary files live in the same directory as the target so the rename
/// stays atomic on one filesystem; failed renames remove the temporary file.
pub(crate) fn atomic_write(path: &Path, contents: &[u8]) -> Result<(), NoteError> {
    let temporary = temporary_path(path);
    fs::write(&temporary, contents).map_err(|source| NoteError::Write {
        path: path.to_path_buf(),
        source,
    })?;
    if let Err(source) = fs::rename(&temporary, path) {
        let _ = fs::remove_file(&temporary);
        return Err(NoteError::Write {
            path: path.to_path_buf(),
            source,
        });
    }
    Ok(())
}

/// Builds a hidden temporary path beside `path` with a process and counter suffix.
///
/// Combining the process id with a per-process atomic counter avoids collisions
/// between concurrent writers while keeping the temporary file on the same
/// filesystem for an atomic rename.
fn temporary_path(path: &Path) -> PathBuf {
    static NEXT_ID: AtomicU64 = AtomicU64::new(0);
    let parent = path.parent().unwrap_or_else(|| Path::new(""));
    let file_name = path.file_name().map_or_else(
        || "note".to_owned(),
        |name| name.to_string_lossy().into_owned(),
    );
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    parent.join(format!(".{file_name}.tmp-{}-{id}", std::process::id()))
}

#[cfg(test)]
mod tests {
    use super::{Note, NoteError, load_note, parse_note, save_note, serialize_note};
    use crate::test_support::TempDir;
    use chrono::{DateTime, FixedOffset};
    use serde_yaml_ng::Value;
    use std::fs;
    use std::path::PathBuf;

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid test timestamp")
    }

    fn existing_note(title: &str, body: &str) -> String {
        format!(
            "---\ntitle: {title}\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\n---\n{body}"
        )
    }

    #[test]
    fn new_note_serializes_front_matter_then_body() {
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let note = Note::new("Welcome", "# Hello\n\nBody", now);
        let serialized = serialize_note(&note).expect("serialize succeeds");
        assert!(serialized.starts_with("---\ntitle: Welcome\n"));
        assert!(serialized.contains("created: 2026-12-14T10:00:00+00:00"));
        assert!(serialized.contains("updated: 2026-12-14T10:00:00+00:00"));
        assert!(serialized.ends_with("---\n# Hello\n\nBody"));

        let parsed = parse_note(&serialized, "Fallback", now, now).expect("parse succeeds");
        assert_eq!(parsed.title, "Welcome");
        assert_eq!(parsed.created, now);
        assert_eq!(parsed.updated, now);
        assert_eq!(parsed.body, "# Hello\n\nBody");
    }

    #[test]
    fn front_matter_is_separated_from_body() {
        let note = parse_note(
            &existing_note("Title", "Line one\nLine two"),
            "Fallback",
            timestamp("2026-02-01T00:00:00+00:00"),
            timestamp("2026-02-02T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        assert_eq!(note.title, "Title");
        assert_eq!(note.body, "Line one\nLine two");
        assert_eq!(note.created, timestamp("2026-01-01T00:00:00+00:00"));
        assert_eq!(note.updated, timestamp("2026-01-02T00:00:00+00:00"));
    }

    #[test]
    fn draft_first_save_assigns_managed_timestamps_and_cleans_failed_writes() {
        let temp = TempDir::new("note-draft");
        let saved_at = timestamp("2026-12-14T12:00:00+00:00");
        let path = temp.path().join("archive.md");
        let note = super::save_new_note(&path, "Archive", "Body", saved_at).expect("first save");
        assert_eq!(note.created, saved_at);
        assert_eq!(note.updated, saved_at);
        let loaded = load_note(&path).expect("load saved");
        assert_eq!(loaded.title, "Archive");
        assert_eq!(loaded.body, "Body");
        assert_eq!(loaded.created, saved_at);
        assert_eq!(loaded.updated, saved_at);

        let before = fs::read(&path).unwrap();
        let error = super::save_new_note(&path, "Other", "Changed", saved_at)
            .expect_err("existing target rejected");
        assert!(matches!(error, NoteError::Write { .. }));
        assert_eq!(fs::read(&path).unwrap(), before);

        let missing_parent = temp.path().join("missing/note.md");
        let error = super::save_new_note(
            &missing_parent,
            "Missing",
            "Body",
            timestamp("2026-12-15T12:00:00+00:00"),
        )
        .expect_err("missing parent fails");
        assert!(matches!(error, NoteError::Write { .. }));
        assert!(!missing_parent.exists());
    }

    #[test]
    fn saving_refreshes_updated_and_preserves_created() {
        let temp = TempDir::new("note-refresh");
        let path = temp.path().join("welcome.md");
        let created = timestamp("2026-01-01T00:00:00+00:00");
        let first_save = timestamp("2026-01-02T00:00:00+00:00");
        let second_save = timestamp("2026-03-04T05:06:07+00:00");

        let mut note = Note::new("Welcome", "Original", created);
        save_note(&path, &mut note, first_save).expect("first save");
        note.body = "Changed".to_owned();
        save_note(&path, &mut note, second_save).expect("second save");

        assert_eq!(note.created, created);
        assert_eq!(note.updated, second_save);
        let reloaded = load_note(&path).expect("load succeeds");
        assert_eq!(reloaded.created, created);
        assert_eq!(reloaded.updated, second_save);
        assert_eq!(reloaded.body, "Changed");
    }

    #[test]
    fn empty_title_is_omitted_from_front_matter() {
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let note = Note::new("", "Untitled body", now);
        let serialized = serialize_note(&note).expect("serialize succeeds");
        assert!(!serialized.contains("title:"));
        assert!(serialized.contains("created: 2026-12-14T10:00:00+00:00"));
        assert!(serialized.ends_with("---\nUntitled body"));

        let parsed = parse_note(&serialized, "unnamed-page-1", now, now).expect("parse succeeds");
        assert_eq!(parsed.title, "unnamed-page-1");
        assert_eq!(parsed.body, "Untitled body");
    }

    #[test]
    fn non_empty_title_is_preserved_in_front_matter() {
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let note = Note::new("Unnamed Page 1", "Body", now);
        let serialized = serialize_note(&note).expect("serialize succeeds");
        assert!(serialized.contains("title: Unnamed Page 1\n"));
    }

    #[test]
    fn new_note_file_save_preserves_tags_and_rejects_existing_target() {
        let temp = TempDir::new("note-new-file-tags");
        let path = temp.path().join("tagged.md");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let mut note = Note::new("Tagged", "Body", now);
        assert!(note.set_tags(&["ideas".to_owned(), "work".to_owned()]));
        super::save_new_note_file(&path, &note).expect("new file saves");
        let loaded = load_note(&path).expect("loads");
        assert_eq!(
            loaded.tags(),
            Some(vec!["ideas".to_owned(), "work".to_owned()])
        );
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert!(matches!(
            super::save_new_note_file(&path, &note).expect_err("existing rejected"),
            NoteError::Write { .. }
        ));
    }

    #[test]
    fn failed_save_does_not_mutate_in_memory_note() {
        let temp = TempDir::new("note-save-fail-state");
        let target = temp.path().join("target");
        fs::create_dir(&target).unwrap();
        let initial = timestamp("2026-01-01T00:00:00+00:00");
        let attempted = timestamp("2026-12-14T12:00:00+00:00");
        let mut note = Note::new("Title", "body", initial);
        let original_metadata = note.metadata.clone();
        let error = save_note(&target, &mut note, attempted).expect_err("save fails");
        assert!(matches!(error, NoteError::Write { .. }));
        assert_eq!(note.updated, initial);
        assert_eq!(note.metadata, original_metadata);
    }

    #[test]
    fn tags_helpers_handle_string_lists_and_empty_removal() {
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let mut note = Note::new("Page", "", now);
        assert_eq!(note.tags(), Some(Vec::new()));

        assert!(note.set_tags(&["ideas".to_owned(), "work".to_owned()]));
        assert_eq!(
            note.tags(),
            Some(vec!["ideas".to_owned(), "work".to_owned()])
        );
        assert!(note.metadata.contains_key("tags"));

        assert!(note.set_tags(&[]));
        assert_eq!(note.tags(), Some(Vec::new()));
        assert!(!note.metadata.contains_key("tags"));
    }

    #[test]
    fn tags_helpers_preserve_unexpected_shapes() {
        let now = timestamp("2026-12-14T10:00:00+00:00");
        for raw in [
            "tags: ideas\n",
            "tags:\n  name: ideas\n",
            "tags: [1, 2]\n",
            "tags: ~\n",
        ] {
            let contents = format!(
                "---\ntitle: Page\ncreated: 2026-12-14T10:00:00+00:00\nupdated: 2026-12-14T10:00:00+00:00\n{raw}---\nBody"
            );
            let mut note = parse_note(&contents, "Fallback", now, now).expect("parse succeeds");
            let original = note.metadata.get("tags").cloned();
            assert_eq!(note.tags(), None);
            assert!(!note.set_tags(&["new".to_owned()]));
            assert_eq!(note.metadata.get("tags").cloned(), original);
        }
    }

    #[test]
    fn custom_fields_and_nested_metadata_survive_edit() {
        let mut note = parse_note(
            "---\ntitle: Custom\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\n  - ideas\nauthor:\n  name: Ada\n  contact:\n    email: ada@example.com\n---\nBody\n",
            "Fallback",
            timestamp("2026-02-01T00:00:00+00:00"),
            timestamp("2026-02-02T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        let expected_tags: Value = serde_yaml_ng::from_str("tags:\n  - work\n  - ideas\nauthor:\n  name: Ada\n  contact:\n    email: ada@example.com\n").unwrap();
        let expected = expected_tags.as_mapping().unwrap();
        assert_eq!(note.metadata.get("tags"), expected.get("tags"));
        assert_eq!(note.metadata.get("author"), expected.get("author"));

        let temp = TempDir::new("note-preserve");
        let path = temp.path().join("custom.md");
        note.body = "Updated body".to_owned();
        let now = timestamp("2026-12-14T12:00:00+00:00");
        save_note(&path, &mut note, now).expect("save succeeds");
        let reloaded = load_note(&path).expect("load succeeds");
        assert_eq!(reloaded.title, "Custom");
        assert_eq!(reloaded.metadata.get("tags"), expected.get("tags"));
        assert_eq!(reloaded.metadata.get("author"), expected.get("author"));
        assert_eq!(reloaded.updated, now);
        assert_eq!(reloaded.body, "Updated body");
    }

    #[test]
    fn plain_markdown_uses_file_stem_and_filesystem_timestamps() {
        let temp = TempDir::new("note-plain");
        let path = temp.path().join("plain-thoughts.md");
        fs::write(&path, "# Plain\n\nNo front matter").unwrap();

        let loaded = load_note(&path).expect("load succeeds");
        assert_eq!(loaded.title, "plain-thoughts");
        assert_eq!(loaded.body, "# Plain\n\nNo front matter");
        assert!(loaded.metadata.is_empty());

        let fallback_created = timestamp("2026-01-01T00:00:00+00:00");
        let fallback_updated = timestamp("2026-01-02T00:00:00+00:00");
        let parsed = parse_note(
            "# Plain\n",
            "plain-thoughts",
            fallback_created,
            fallback_updated,
        )
        .expect("parse succeeds");
        assert_eq!(parsed.title, "plain-thoughts");
        assert_eq!(parsed.created, fallback_created);
        assert_eq!(parsed.updated, fallback_updated);
    }

    #[test]
    fn saving_plain_markdown_adds_managed_metadata_and_keeps_body() {
        let temp = TempDir::new("note-plain-save");
        let path = temp.path().join("plain.md");
        fs::write(&path, "Original body").unwrap();
        let original = load_note(&path).expect("load succeeds");
        assert_eq!(
            fs::read_to_string(&path).expect("read original"),
            "Original body"
        );

        let mut note = original.clone();
        let now = timestamp("2026-12-14T12:00:00+00:00");
        save_note(&path, &mut note, now).expect("save succeeds");
        let raw = fs::read_to_string(&path).unwrap();
        assert!(raw.starts_with("---\n"));
        assert!(raw.contains("title: plain\n"));
        assert!(raw.ends_with("---\nOriginal body"));
        let reloaded = load_note(&path).expect("reload succeeds");
        assert_eq!(reloaded.title, "plain");
        assert_eq!(reloaded.created, original.created);
        assert_eq!(reloaded.updated, now);
        assert_eq!(reloaded.body, "Original body");
    }

    #[test]
    fn malformed_yaml_reports_error_and_leaves_file_unchanged() {
        let temp = TempDir::new("note-bad-yaml");
        let path = temp.path().join("broken.md");
        let contents = "---\ntitle: [unclosed\n---\nBody\n";
        fs::write(&path, contents).unwrap();

        let error = load_note(&path).expect_err("load fails");
        assert!(matches!(error, NoteError::InvalidFrontMatter { .. }));
        assert_eq!(fs::read_to_string(&path).unwrap(), contents);
    }

    #[test]
    fn non_mapping_front_matter_is_rejected() {
        let error = parse_note(
            "---\n- one\n- two\n---\nBody",
            "Fallback",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-01T00:00:00+00:00"),
        )
        .expect_err("parse fails");
        assert!(matches!(error, NoteError::FrontMatterNotMapping));
    }

    #[test]
    fn malformed_managed_fields_are_rejected() {
        let error = parse_note(
            "---\ntitle: Note\ncreated: not-a-date\nupdated: 2026-01-01T00:00:00+00:00\n---\nBody",
            "Fallback",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-01T00:00:00+00:00"),
        )
        .expect_err("parse fails");
        assert!(matches!(error, NoteError::InvalidTimestamp { .. }));
    }

    #[test]
    fn missing_managed_fields_fall_back_while_unknown_fields_survive() {
        let note = parse_note(
            "---\ntags: [todo]\n---\nBody",
            "Fallback",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-02T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        assert_eq!(note.title, "Fallback");
        assert_eq!(note.created, timestamp("2026-01-01T00:00:00+00:00"));
        assert_eq!(note.updated, timestamp("2026-01-02T00:00:00+00:00"));
        assert!(note.metadata.contains_key("tags"));
    }

    #[test]
    fn atomic_save_replaces_file_without_leftover_temporary_files() {
        let temp = TempDir::new("note-atomic");
        let path = temp.path().join("note.md");
        fs::write(&path, "old").unwrap();
        let mut note = parse_note(
            &existing_note("Title", "new body"),
            "Fallback",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-01T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        save_note(&path, &mut note, timestamp("2026-02-01T00:00:00+00:00")).expect("save succeeds");
        let entries: Vec<_> = fs::read_dir(temp.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(entries, vec![std::ffi::OsString::from("note.md")]);
    }

    #[test]
    fn failed_atomic_save_cleans_up_temporary_file() {
        let temp = TempDir::new("note-atomic-fail");
        let target = temp.path().join("target");
        fs::create_dir(&target).unwrap();
        let mut note = Note::new("Title", "body", timestamp("2026-01-01T00:00:00+00:00"));
        let error = save_note(&target, &mut note, timestamp("2026-01-01T00:00:00+00:00"))
            .expect_err("save fails");
        assert!(matches!(error, NoteError::Write { .. }));
        let entries: Vec<_> = fs::read_dir(temp.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(entries, vec![std::ffi::OsString::from("target")]);
    }

    #[test]
    fn front_matter_without_closing_delimiter_is_plain_markdown() {
        let note = parse_note(
            "---\nnot front matter",
            "Plain",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-01T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        assert_eq!(note.title, "Plain");
        assert_eq!(note.body, "---\nnot front matter");
        assert!(note.metadata.is_empty());
    }

    #[test]
    fn crlf_front_matter_is_supported() {
        let note = parse_note(
            "---\r\ntitle: Windows\r\ncreated: 2026-01-01T00:00:00+00:00\r\nupdated: 2026-01-02T00:00:00+00:00\r\n---\r\nBody\r\n",
            "Fallback",
            timestamp("2026-01-01T00:00:00+00:00"),
            timestamp("2026-01-01T00:00:00+00:00"),
        )
        .expect("parse succeeds");
        assert_eq!(note.title, "Windows");
        assert_eq!(note.body, "Body\r\n");
    }

    #[test]
    fn load_note_reports_invalid_utf8() {
        let temp = TempDir::new("note-utf8");
        let path = temp.path().join("binary.md");
        fs::write(&path, [0xff, 0xfe, 0x00]).unwrap();
        let error = load_note(&path).expect_err("load fails");
        assert!(matches!(error, NoteError::InvalidUtf8(_)));
    }

    #[test]
    fn error_display_mentions_path() {
        let error = NoteError::Read {
            path: PathBuf::from("/tmp/note.md"),
            source: std::io::Error::new(std::io::ErrorKind::NotFound, "missing"),
        };
        assert!(error.to_string().contains("/tmp/note.md"));
    }
}
