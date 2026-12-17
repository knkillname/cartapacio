//! Tests for Page Properties dialog helpers.

use super::{
    PropertiesDismissal, PropertiesFocus, PropertiesSaveError, entry_accessible_name, entry_indent,
    properties_dismissal, properties_draft_note, properties_mnemonic_base,
    properties_save_error_message,
};
use cartapacio::capabilities::{PageDetailAction, PageDetailEntry};
use cartapacio::document::note::NoteError;
use cartapacio::notebook::{NoteManagementError, PathProblem};
use chrono::DateTime;
use std::io;
use std::path::PathBuf;

#[test]
fn properties_save_errors_use_complete_localized_messages() {
    let note_error = PropertiesSaveError::Note(NoteError::Write {
        path: PathBuf::from("page.md"),
        source: io::Error::other("disk full"),
    });
    assert_eq!(
        properties_save_error_message(&note_error),
        "Couldn’t save page.md: disk full"
    );
    let management_error = PropertiesSaveError::Management(NoteManagementError::InvalidPath {
        problem: PathProblem::Hidden(PathBuf::from(".draft")),
    });
    assert_eq!(
        properties_save_error_message(&management_error),
        "A page name cannot contain hidden entries"
    );
    let message = PropertiesSaveError::Message("Complete localized message".to_owned());
    assert_eq!(
        properties_save_error_message(&message),
        "Complete localized message"
    );
}

#[test]
fn pending_properties_draft_uses_directory_title_and_empty_tags_without_writing() {
    let now = DateTime::parse_from_rfc3339("2026-12-15T10:00:00+00:00").unwrap();
    let note = properties_draft_note(std::path::Path::new("Journal/2026/12"), now);
    assert_eq!(note.title, "12");
    assert_eq!(note.body, "");
    assert_eq!(note.tags(), Some(Vec::new()));
    assert_eq!(
        note.metadata.get("mime"),
        Some(&serde_yaml_ng::Value::from("application/x-cartapacio-note"))
    );
}

#[test]
fn pending_navigation_skips_focus_restore_and_clears_target() {
    let mut pending = Some(PathBuf::from("/notebook/Notes.md"));
    assert_eq!(
        properties_dismissal(&mut pending, PropertiesFocus::OpenPage),
        PropertiesDismissal::Navigate(PathBuf::from("/notebook/Notes.md"))
    );
    assert_eq!(pending, None);
}

#[test]
fn closing_without_navigation_restores_original_focus() {
    let mut pending = None;
    let focus = PropertiesFocus::Sidebar(PathBuf::from("Notes"));
    assert_eq!(
        properties_dismissal(&mut pending, focus.clone()),
        PropertiesDismissal::RestoreFocus(focus)
    );
    assert_eq!(pending, None);
}

#[test]
fn level_indentation_is_distinct_and_compact() {
    assert_eq!(entry_indent(0), 0);
    assert_eq!(entry_indent(1), 0);
    assert_eq!(entry_indent(2), 16);
    assert_eq!(entry_indent(6), 80);
}

#[test]
fn accessible_names_include_sections_for_navigation_entries() {
    let page = PageDetailEntry {
        label: "Notes".to_owned(),
        detail: None,
        level: 0,
        action: PageDetailAction::OpenPage {
            relative_path: PathBuf::from("Notes.md"),
        },
    };
    assert_eq!(
        entry_accessible_name(&page, Some("See Also")),
        "Open Notes from See Also"
    );
    assert_eq!(entry_accessible_name(&page, None), "Open Notes");
    let fact = PageDetailEntry {
        label: "Words".to_owned(),
        detail: Some("42".to_owned()),
        level: 0,
        action: PageDetailAction::None,
    };
    assert_eq!(entry_accessible_name(&fact, Some("Page Facts")), "Words");
}

#[test]
fn detail_access_keys_avoid_fixed_dialog_keys_and_stay_unique() {
    let mut mnemonics = properties_mnemonic_base();
    let mut used = vec!['c', 't'];
    for label in [
        "What Links Here",
        "See Also",
        "Related Pages",
        "Page Facts",
        "Notes",
        "Projects",
    ] {
        let mnemonic = mnemonics
            .claim(label, None)
            .unwrap_or_else(|| panic!("no access key for `{label}`"));
        let key = mnemonic.to_ascii_lowercase();
        assert!(
            used.iter().all(|&existing| existing != key),
            "access key `{mnemonic}` for `{label}` collides with fixed dialog keys"
        );
        used.push(key);
    }
}
