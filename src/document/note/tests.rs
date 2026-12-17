//! Unit tests for the note file codec.

use super::{
    HeaderInspection, NOTE_MIME, Note, NoteError, inspect_note_file_header, inspect_note_header,
    load_note, parse_note, save_new_note_file, save_note, serialize_note, write_note_file,
};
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
        "---\nmime: {NOTE_MIME}\ntitle: {title}\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\n---\n{body}"
    )
}

#[test]
fn new_note_serializes_front_matter_then_body() {
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let note = Note::new("Welcome", "# Hello\n\nBody", now);
    let serialized = serialize_note(&note).expect("serialize succeeds");
    assert!(serialized.starts_with("---\n"));
    assert!(serialized.contains("mime: application/x-cartapacio-note"));
    assert!(serialized.contains("title: Welcome\n"));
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
            "---\nmime: application/x-cartapacio-note\ntitle: Page\ncreated: 2026-12-14T10:00:00+00:00\nupdated: 2026-12-14T10:00:00+00:00\n{raw}---\nBody"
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
        "---\nmime: application/x-cartapacio-note\ntitle: Custom\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\n  - ideas\nauthor:\n  name: Ada\n  contact:\n    email: ada@example.com\n---\nBody\n",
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
    assert_eq!(reloaded.metadata.get("mime"), Some(&Value::from(NOTE_MIME)));
    assert_eq!(reloaded.metadata.get("tags"), expected.get("tags"));
    assert_eq!(reloaded.metadata.get("author"), expected.get("author"));
    assert_eq!(reloaded.updated, now);
    assert_eq!(reloaded.body, "Updated body");
}

#[test]
fn plain_markdown_is_not_a_note() {
    let temp = TempDir::new("note-plain");
    let path = temp.path().join("plain-thoughts.md");
    let contents = "# Plain\n\nNo front matter";
    fs::write(&path, contents).unwrap();

    let error = load_note(&path).expect_err("plain markdown is rejected");
    assert!(matches!(error, NoteError::NotNote));
    assert_eq!(fs::read_to_string(&path).unwrap(), contents);

    let fallback_created = timestamp("2026-01-01T00:00:00+00:00");
    let fallback_updated = timestamp("2026-01-02T00:00:00+00:00");
    let error = parse_note(
        "# Plain\n",
        "plain-thoughts",
        fallback_created,
        fallback_updated,
    )
    .expect_err("plain markdown is rejected");
    assert!(matches!(error, NoteError::NotNote));

    let saved_at = timestamp("2026-12-14T12:00:00+00:00");
    let note = Note::new("plain", "Body", saved_at);
    let mut existing = Note::new("plain", "Body", saved_at);
    let write_error =
        save_note(&path, &mut existing, saved_at).expect_err("plain markdown is never overwritten");
    assert!(matches!(write_error, NoteError::NotNote));
    let write_error =
        write_note_file(&path, &note).expect_err("plain markdown is never overwritten");
    assert!(matches!(write_error, NoteError::NotNote));
    assert_eq!(fs::read_to_string(&path).unwrap(), contents);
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
        "---\nmime: application/x-cartapacio-note\ntitle: Note\ncreated: not-a-date\nupdated: 2026-01-01T00:00:00+00:00\n---\nBody",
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
        "---\nmime: application/x-cartapacio-note\ntags: [todo]\n---\nBody",
        "Fallback",
        timestamp("2026-01-01T00:00:00+00:00"),
        timestamp("2026-01-02T00:00:00+00:00"),
    )
    .expect("parse succeeds");
    assert_eq!(note.title, "Fallback");
    assert_eq!(note.created, timestamp("2026-01-01T00:00:00+00:00"));
    assert_eq!(note.updated, timestamp("2026-01-02T00:00:00+00:00"));
    assert!(note.metadata.contains_key("tags"));
    assert_eq!(note.metadata.get("mime"), Some(&Value::from(NOTE_MIME)));
}

#[test]
fn atomic_save_replaces_file_without_leftover_temporary_files() {
    let temp = TempDir::new("note-atomic");
    let path = temp.path().join("note.md");
    fs::write(&path, existing_note("Title", "old")).unwrap();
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
fn front_matter_without_closing_delimiter_is_not_a_note() {
    let error = parse_note(
        "---\nnot front matter",
        "Plain",
        timestamp("2026-01-01T00:00:00+00:00"),
        timestamp("2026-01-01T00:00:00+00:00"),
    )
    .expect_err("unclosed front matter is rejected");
    assert!(matches!(error, NoteError::NotNote));
}

#[test]
fn crlf_front_matter_is_supported() {
    let note = parse_note(
        "---\r\nmime: application/x-cartapacio-note\r\ntitle: Windows\r\ncreated: 2026-01-01T00:00:00+00:00\r\nupdated: 2026-01-02T00:00:00+00:00\r\n---\r\nBody\r\n",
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

#[test]
fn missing_or_different_marker_is_not_a_note() {
    let now = timestamp("2026-01-01T00:00:00+00:00");
    for contents in [
        "---\ntitle: Missing\n---\nBody",
        "---\nmime: text/markdown\ntitle: Other\n---\nBody",
        "---\nmime: 42\ntitle: Wrong Type\n---\nBody",
    ] {
        let error = parse_note(contents, "Fallback", now, now).expect_err("marker required");
        assert!(matches!(error, NoteError::NotNote));
        assert_eq!(inspect_note_header(contents), HeaderInspection::NotNote);
    }
}

#[test]
fn header_inspection_classifies_valid_and_malformed_files() {
    let now = timestamp("2026-01-01T00:00:00+00:00");
    let valid = "---\nmime: application/x-cartapacio-note\ntitle: Home\ncreated: 2026-01-01T00:00:00+00:00\ncustom: kept\n---\nBody that is ignored";
    match inspect_note_header(valid) {
        HeaderInspection::Note(header) => {
            assert_eq!(header.title.as_deref(), Some("Home"));
            assert_eq!(header.created, Some(now));
            assert_eq!(header.updated, None);
            assert_eq!(header.metadata.get("custom"), Some(&Value::from("kept")));
        }
        HeaderInspection::NotNote => panic!("valid marker should be a note"),
    }
    for contents in [
        "---\ntitle: No Marker\n---\nBody",
        "---\nmime: application/x-cartapacio-note\ntitle: [unclosed\n---\nBody",
        "---\nmime: application/x-cartapacio-note\ncreated: not-a-date\n---\nBody",
        "---\n- list\n---\nBody",
    ] {
        assert_eq!(inspect_note_header(contents), HeaderInspection::NotNote);
    }
}

#[test]
fn header_file_inspection_reads_only_a_bounded_prefix() {
    let temp = TempDir::new("note-header-file");
    let note_path = temp.path().join("valid.md");
    let contents = existing_note("Valid", &"body ".repeat(30_000));
    fs::write(&note_path, &contents).unwrap();
    assert!(matches!(
        inspect_note_file_header(&note_path).expect("header inspection"),
        HeaderInspection::Note(header) if header.title.as_deref() == Some("Valid")
    ));

    let plain_path = temp.path().join("plain.md");
    fs::write(&plain_path, "# no header\n").unwrap();
    assert_eq!(
        inspect_note_file_header(&plain_path).expect("header inspection"),
        HeaderInspection::NotNote
    );
    let missing = temp.path().join("missing.md");
    assert!(matches!(
        inspect_note_file_header(&missing),
        Err(NoteError::Read { .. })
    ));
}

#[test]
fn save_new_note_file_writes_marker_and_preserves_unknown_fields() {
    let temp = TempDir::new("note-new-marker");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let mut note = Note::new("Marked", "Body", now);
    note.metadata
        .insert(Value::from("custom"), Value::from("yes"));
    let path = temp.path().join("marked.md");
    save_new_note_file(&path, &note).expect("save new");
    let raw = fs::read_to_string(&path).unwrap();
    assert!(raw.contains("mime: application/x-cartapacio-note"));
    assert!(raw.contains("custom: yes"));
    let loaded = load_note(&path).expect("load");
    assert_eq!(loaded.metadata.get("mime"), Some(&Value::from(NOTE_MIME)));
    assert_eq!(loaded.metadata.get("custom"), Some(&Value::from("yes")));
}

#[test]
fn malformed_yaml_is_not_a_note_and_bytes_are_unchanged() {
    let contents = "---\nmime: application/x-cartapacio-note\ntitle: [unclosed\n---\nBody\n";
    assert_eq!(inspect_note_header(contents), HeaderInspection::NotNote);
    let temp = TempDir::new("note-malformed-header");
    let path = temp.path().join("broken.md");
    fs::write(&path, contents).unwrap();
    assert_eq!(
        inspect_note_file_header(&path).expect("inspect"),
        HeaderInspection::NotNote
    );
    assert!(load_note(&path).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), contents);
}
