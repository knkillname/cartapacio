//! Reading, parsing, serializing, and atomically saving Markdown note files.
//!
//! A Cartapacio note is a UTF-8 Markdown file whose YAML front matter is
//! delimited by `---` lines and carries the managed marker
//! `mime: application/x-cartapacio-note`. The managed fields `title`,
//! `created`, and `updated` are interpreted while unknown YAML keys are
//! preserved. An empty title is omitted from serialized front matter. Files
//! without the marker, without front matter, or with malformed front matter
//! are not Cartapacio notes and are never overwritten by the codec.

use std::fs;
use std::fs::File;
use std::io;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, FixedOffset, Local};
use serde_yaml_ng::{Mapping, Value};

use crate::i18n::t;

/// Exact YAML `mime` marker required in every Cartapacio note header.
pub const NOTE_MIME: &str = "application/x-cartapacio-note";

/// Maximum prefix of a Markdown file inspected when reading only front matter.
const MAX_HEADER_BYTES: u64 = 64 * 1024;

/// Header-only metadata parsed from a marker-valid Cartapacio note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NoteHeader {
    /// Managed note title stored in YAML front matter when present.
    pub title: Option<String>,
    /// Managed creation timestamp stored in RFC 3339 format when present.
    pub created: Option<DateTime<FixedOffset>>,
    /// Managed last-updated timestamp stored in RFC 3339 format when present.
    pub updated: Option<DateTime<FixedOffset>>,
    /// Complete YAML mapping including the marker and preserved unknown fields.
    pub metadata: Mapping,
}

/// Result of inspecting a Markdown file's front matter for the note marker.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HeaderInspection {
    /// The file carries the exact marker and valid managed fields.
    Note(NoteHeader),
    /// The file is not a Cartapacio note and must not be parsed or overwritten.
    NotNote,
}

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
    /// The file is not a Cartapacio note because its marker is absent or different.
    #[error("file is not a Cartapacio note: missing or invalid `mime` marker")]
    NotNote,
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
        let mut metadata = Mapping::new();
        metadata.insert(Value::from("mime"), Value::from(NOTE_MIME));
        Self {
            title: title.to_owned(),
            created: now,
            updated: now,
            body: body.to_owned(),
            metadata,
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
/// Managed fields, including the `mime: application/x-cartapacio-note` marker,
/// override any same-named entries in `note.metadata`, while unknown fields are
/// preserved. An empty `title` is omitted from front matter.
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
/// assert!(serialized.contains("mime: application/x-cartapacio-note"));
/// let parsed = parse_note(&serialized, "Fallback", now, now).unwrap();
/// assert_eq!(parsed.title, "Welcome");
/// assert_eq!(parsed.body, "# Hello\n");
/// ```
pub fn serialize_note(note: &Note) -> Result<String, NoteError> {
    let metadata = managed_metadata(note);
    serialize_with_metadata(&metadata, &note.body)
}

/// Inspects only the header of a Markdown document for a valid Cartapacio marker.
///
/// Files without front matter, with malformed or non-mapping YAML, with a
/// missing or different `mime` marker, or with invalid managed fields are
/// classified as [`HeaderInspection::NotNote`]. The body is ignored.
///
/// # Examples
///
/// ```
/// use cartapacio::document::note::{HeaderInspection, inspect_note_header};
///
/// let note = inspect_note_header(
///     "---\nmime: application/x-cartapacio-note\ntitle: Home\n---\nBody",
/// );
/// assert!(matches!(note, HeaderInspection::Note(header) if header.title.as_deref() == Some("Home")));
/// assert!(matches!(
///     inspect_note_header("# Plain Markdown\n"),
///     HeaderInspection::NotNote
/// ));
/// ```
#[must_use]
pub fn inspect_note_header(contents: &str) -> HeaderInspection {
    let Some((yaml, _body)) = split_front_matter(contents) else {
        return HeaderInspection::NotNote;
    };
    let Ok(metadata) = parse_metadata(yaml) else {
        return HeaderInspection::NotNote;
    };
    if !has_cartapacio_marker(&metadata) {
        return HeaderInspection::NotNote;
    }
    let title = match metadata.get("title") {
        Some(Value::String(value)) => Some(value.clone()),
        Some(_) => return HeaderInspection::NotNote,
        None => None,
    };
    let Ok(created) = parse_optional_timestamp(&metadata, "created") else {
        return HeaderInspection::NotNote;
    };
    let Ok(updated) = parse_optional_timestamp(&metadata, "updated") else {
        return HeaderInspection::NotNote;
    };
    HeaderInspection::Note(NoteHeader {
        title,
        created,
        updated,
        metadata,
    })
}

/// Reads a bounded prefix of a file and classifies its front matter header.
///
/// Only the front matter is inspected, so large bodies are never loaded as
/// notes while scanning. Unreadable or non-UTF-8 files are reported as errors
/// or non-notes rather than parsed as pages.
///
/// # Errors
///
/// Returns [`NoteError::Read`] when the path cannot be opened or read.
pub fn inspect_note_file_header(path: &Path) -> Result<HeaderInspection, NoteError> {
    let file = File::open(path).map_err(|source| NoteError::Read {
        path: path.to_path_buf(),
        source,
    })?;
    let mut bytes = Vec::new();
    file.take(MAX_HEADER_BYTES)
        .read_to_end(&mut bytes)
        .map_err(|source| NoteError::Read {
            path: path.to_path_buf(),
            source,
        })?;
    let contents = String::from_utf8_lossy(&bytes);
    Ok(inspect_note_header(&contents))
}

/// Parses note contents, requiring valid marker front matter.
///
/// Fallback title and timestamps apply only when a marker-valid note omits
/// those managed fields. Files without front matter, without the exact
/// Cartapacio marker, or with malformed front matter are rejected as non-notes.
///
/// # Errors
///
/// Returns an error when front matter is missing the marker, malformed, not a
/// mapping, or has invalid managed fields.
pub fn parse_note(
    contents: &str,
    fallback_title: &str,
    fallback_created: DateTime<FixedOffset>,
    fallback_updated: DateTime<FixedOffset>,
) -> Result<Note, NoteError> {
    let Some((yaml, body)) = split_front_matter(contents) else {
        return Err(NoteError::NotNote);
    };
    let metadata = parse_metadata(yaml)?;
    if !has_cartapacio_marker(&metadata) {
        return Err(NoteError::NotNote);
    }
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

/// Reports whether metadata carries the exact Cartapacio note marker value.
fn has_cartapacio_marker(metadata: &Mapping) -> bool {
    matches!(
        metadata.get("mime"),
        Some(Value::String(value)) if value == NOTE_MIME
    )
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
        || t("Untitled"),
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
/// place so a partial write cannot corrupt an existing note. An existing
/// regular file is overwritten only when it carries a valid Cartapacio marker.
///
/// # Errors
///
/// Returns an error when the target is a non-note, the note cannot be
/// serialized, or the file cannot be written or renamed.
pub fn write_note_file(path: &Path, note: &Note) -> Result<(), NoteError> {
    ensure_existing_target_is_note(path)?;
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
/// failure the on-disk and in-memory notes remain unchanged. An existing
/// regular file is overwritten only when it carries a valid Cartapacio marker.
///
/// # Errors
///
/// Returns an error when the target is a non-note, the note cannot be
/// serialized, or the file cannot be written or renamed.
pub fn save_note(
    path: &Path,
    note: &mut Note,
    now: DateTime<FixedOffset>,
) -> Result<(), NoteError> {
    ensure_existing_target_is_note(path)?;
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

/// Rejects overwriting an existing regular file that is not a Cartapacio note.
///
/// Directories and other non-file entries are left to the atomic write so the
/// returned error consistently reports a write failure for the target path.
fn ensure_existing_target_is_note(path: &Path) -> Result<(), NoteError> {
    match fs::symlink_metadata(path) {
        Err(source) if source.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(NoteError::Read {
            path: path.to_path_buf(),
            source,
        }),
        Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => {
            match inspect_note_file_header(path)? {
                HeaderInspection::Note(_) => Ok(()),
                HeaderInspection::NotNote => Err(NoteError::NotNote),
            }
        }
        Ok(_) => Ok(()),
    }
}

/// Reads an optional RFC 3339 timestamp field for header inspection.
fn parse_optional_timestamp(
    metadata: &Mapping,
    field: &'static str,
) -> Result<Option<DateTime<FixedOffset>>, NoteError> {
    match metadata.get(field) {
        None => Ok(None),
        Some(Value::String(value)) => {
            DateTime::parse_from_rfc3339(value)
                .map(Some)
                .map_err(|_| NoteError::InvalidTimestamp {
                    field,
                    value: value.clone(),
                })
        }
        Some(_) => Err(NoteError::InvalidManagedField { field }),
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
    mapping.insert(Value::from("mime"), Value::from(NOTE_MIME));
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
mod tests;
