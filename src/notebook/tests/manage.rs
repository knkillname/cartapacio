//! Page management tests for pending pages and complete asset bundles.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::document::note::load_note;

use super::write_managed_note;
use crate::notebook::{
    NoteManagementError, delete_page, move_page, move_page_with_ignored, rename_page,
    rename_page_with_ignored, restore_deleted_page, scan_notebook,
};
use crate::test_support::TempDir;

fn timestamp(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).expect("valid timestamp")
}

#[test]
fn rename_and_move_keep_assets_and_nested_asset_folders_with_bundle() {
    let temp = TempDir::new("manage-assets-rename");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
    temp.write("Projects/diagrams/flow.svg", "<svg/>");
    temp.write("Projects/Plan/budget.csv", "1,2");
    temp.write("Projects/logo.png", "PNG");
    let now = timestamp("2026-12-14T12:00:00+00:00");

    let changed = rename_page(temp.path(), Path::new("Projects"), "Work", now).expect("rename");
    assert_eq!(changed.new_base, PathBuf::from("work"));
    assert!(temp.path().join("work.md").is_file());
    assert_eq!(
        fs::read_to_string(temp.path().join("work/diagrams/flow.svg")).unwrap(),
        "<svg/>"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("work/Plan/budget.csv")).unwrap(),
        "1,2"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("work/logo.png")).unwrap(),
        "PNG"
    );
    assert!(!temp.path().join("Projects.md").exists());
    assert!(!temp.path().join("Projects").exists());

    temp.mkdir("Archive");
    let moved = move_page(temp.path(), Path::new("work"), Path::new("Archive"), now).expect("move");
    assert_eq!(moved.new_base, PathBuf::from("Archive/work"));
    assert_eq!(
        fs::read_to_string(temp.path().join("Archive/work/diagrams/flow.svg")).unwrap(),
        "<svg/>"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("Archive/work/Plan/budget.csv")).unwrap(),
        "1,2"
    );
    assert!(temp.path().join("Archive/work.md").is_file());
    let notebook = scan_notebook(temp.path()).unwrap();
    assert!(notebook.find_page(Path::new("Archive/work")).is_some());
    assert!(notebook.find_page(Path::new("Archive/work/Plan")).is_some());
}

#[test]
fn delete_and_undo_restore_exact_asset_bundle_bytes() {
    let temp = TempDir::new("manage-assets-delete");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    temp.mkdir("Projects");
    fs::write(temp.path().join("Projects/photo.jpg"), [0, 1, 2, 255]).unwrap();
    temp.write("Projects/nested/report.pdf", "pdf bytes");
    let root_before = fs::read(temp.path().join("Projects.md")).unwrap();
    let photo_before = fs::read(temp.path().join("Projects/photo.jpg")).unwrap();

    let deleted = delete_page(temp.path(), Path::new("Projects")).expect("delete");
    assert!(!temp.path().join("Projects.md").exists());
    assert!(!temp.path().join("Projects").exists());
    assert_eq!(deleted.content_bytes.as_ref(), Some(&root_before));
    assert!(
        deleted
            .files
            .iter()
            .any(|file| file.relative_path == Path::new("Projects/photo.jpg"))
    );

    restore_deleted_page(temp.path(), &deleted).expect("restore");
    assert_eq!(
        fs::read(temp.path().join("Projects.md")).unwrap(),
        root_before
    );
    assert_eq!(
        fs::read(temp.path().join("Projects/photo.jpg")).unwrap(),
        photo_before
    );
    assert_eq!(
        fs::read(temp.path().join("Projects/nested/report.pdf")).unwrap(),
        b"pdf bytes"
    );

    let deleted_again = delete_page(temp.path(), Path::new("Projects")).expect("delete again");
    temp.write("Projects/photo.jpg", "occupying");
    assert!(matches!(
        restore_deleted_page(temp.path(), &deleted_again).expect_err("conflict"),
        NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("Projects/photo.jpg")).unwrap(),
        "occupying"
    );
}

#[test]
fn page_rename_and_move_with_ignored_leave_ignored_notes_unchanged() {
    let temp = TempDir::new("manage-ignored-rewrite");
    write_managed_note(&temp, "work.md", "Work", "Root");
    write_managed_note(&temp, "home.md", "Home", "[Work](work.md)");
    write_managed_note(&temp, "Archive/ref.md", "Ref", "[Work](../work.md)");
    let ignored = [PathBuf::from("Archive")];
    let now = timestamp("2026-12-14T12:00:00+00:00");

    rename_page_with_ignored(temp.path(), Path::new("work"), "Renamed", now, &ignored)
        .expect("rename with ignored");
    assert_eq!(
        load_note(&temp.path().join("home.md")).unwrap().body,
        "[Work](renamed.md)"
    );
    assert_eq!(
        load_note(&temp.path().join("Archive/ref.md")).unwrap().body,
        "[Work](../work.md)"
    );

    temp.mkdir("archive");
    write_managed_note(
        &temp,
        "home.md",
        "Home",
        "[Work](renamed.md) and [Ignored](Archive/ref.md)",
    );
    move_page_with_ignored(
        temp.path(),
        Path::new("renamed"),
        Path::new("archive"),
        now,
        &ignored,
    )
    .expect("move with ignored");
    assert_eq!(
        load_note(&temp.path().join("home.md")).unwrap().body,
        "[Work](archive/renamed.md) and [Ignored](Archive/ref.md)"
    );
    assert_eq!(
        load_note(&temp.path().join("Archive/ref.md")).unwrap().body,
        "[Work](../work.md)"
    );
}

#[test]
fn pending_page_rename_move_and_delete_keep_bundle_and_leave_non_note_sibling() {
    let temp = TempDir::new("manage-pending");
    write_managed_note(&temp, "Journal/2026/Note.md", "Note", "Body");
    temp.write("Journal/2026/cover.png", "cover");
    temp.write("Journal.md", "not a note sibling");
    let now = timestamp("2026-12-14T12:00:00+00:00");

    let changed =
        rename_page(temp.path(), Path::new("Journal"), "Diary", now).expect("rename pending");
    assert_eq!(changed.new_base, PathBuf::from("diary"));
    assert!(!temp.path().join("diary.md").exists());
    assert!(temp.path().join("diary/2026/Note.md").is_file());
    assert_eq!(
        fs::read_to_string(temp.path().join("diary/2026/cover.png")).unwrap(),
        "cover"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("Journal.md")).unwrap(),
        "not a note sibling"
    );

    temp.mkdir("Archive");
    let moved = move_page(temp.path(), Path::new("diary"), Path::new("Archive"), now)
        .expect("move pending");
    assert_eq!(moved.new_base, PathBuf::from("Archive/diary"));
    assert!(temp.path().join("Archive/diary/2026/Note.md").is_file());
    assert!(!temp.path().join("Archive/diary.md").exists());

    let deleted = delete_page(temp.path(), Path::new("Archive/diary")).expect("delete pending");
    assert!(!temp.path().join("Archive/diary").exists());
    assert!(deleted.content_bytes.is_none());
    assert!(
        deleted
            .files
            .iter()
            .any(|file| file.relative_path == Path::new("Archive/diary/2026/cover.png"))
    );
    restore_deleted_page(temp.path(), &deleted).expect("restore pending");
    assert!(temp.path().join("Archive/diary/2026/Note.md").is_file());
    assert_eq!(
        fs::read_to_string(temp.path().join("Archive/diary/2026/cover.png")).unwrap(),
        "cover"
    );
}

#[test]
fn non_note_content_and_collisions_are_never_overwritten_or_removed() {
    let temp = TempDir::new("manage-non-note");
    temp.write("Plain.md", "plain markdown");
    let error = rename_page(
        temp.path(),
        Path::new("Plain"),
        "Changed",
        timestamp("2026-12-14T12:00:00+00:00"),
    )
    .expect_err("non-note is not a page");
    assert!(matches!(error, NoteManagementError::NotFound { .. }));
    assert_eq!(
        fs::read_to_string(temp.path().join("Plain.md")).unwrap(),
        "plain markdown"
    );
    assert!(matches!(
        delete_page(temp.path(), Path::new("Plain")).expect_err("non-note delete"),
        NoteManagementError::NotFound { .. }
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("Plain.md")).unwrap(),
        "plain markdown"
    );

    write_managed_note(&temp, "Source.md", "Source", "Body");
    temp.write("target.md", "occupying non-note");
    assert!(matches!(
        rename_page(
            temp.path(),
            Path::new("Source"),
            "Target",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("target collision"),
        NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("target.md")).unwrap(),
        "occupying non-note"
    );
    assert!(temp.path().join("Source.md").is_file());

    temp.write("BadParent.md", "not a note");
    assert!(matches!(
        crate::notebook::create_note(
            temp.path(),
            Path::new("BadParent"),
            "Child",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("non-note parent rejected"),
        NoteManagementError::InvalidPath { .. }
    ));
    assert!(!temp.path().join("BadParent").exists());
}

#[test]
fn materialize_draft_creates_parents_marker_and_cleans_failed_creation() {
    let temp = TempDir::new("manage-materialize");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let status = crate::notebook::materialize_draft_note(
        temp.path(),
        Path::new("Journal/2026/new-idea.md"),
        "New idea",
        "Body without heading",
        now,
    )
    .expect("materialize draft");
    assert_eq!(status.title, "New idea");
    assert_eq!(status.body, "Body without heading");
    let raw = fs::read_to_string(temp.path().join("Journal/2026/new-idea.md")).unwrap();
    assert!(raw.contains("mime: application/x-cartapacio-note"));
    assert!(raw.ends_with("---\nBody without heading"));
    assert!(!raw.contains("# New idea"));

    let existing_before = fs::read(temp.path().join("Journal/2026/new-idea.md")).unwrap();
    assert!(matches!(
        crate::notebook::materialize_draft_note(
            temp.path(),
            Path::new("Journal/2026/new-idea.md"),
            "Other",
            "Overwrite",
            now,
        )
        .expect_err("collision rejected"),
        NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read(temp.path().join("Journal/2026/new-idea.md")).unwrap(),
        existing_before
    );

    let temp_fail = TempDir::new("manage-materialize-fail");
    let long_component = "a".repeat(300);
    let relative = PathBuf::from(format!("Deep/{long_component}/note.md"));
    assert!(matches!(
        crate::notebook::materialize_draft_note(temp_fail.path(), &relative, "Title", "Body", now,)
            .expect_err("long parent fails"),
        NoteManagementError::Io { .. }
    ));
    assert!(!temp_fail.path().join("Deep").exists());
    assert!(!temp_fail.path().join(&relative).exists());

    let temp_hidden = TempDir::new("manage-materialize-hidden");
    for invalid in [
        Path::new("../escape.md"),
        Path::new("/absolute.md"),
        Path::new(".hidden/note.md"),
        Path::new("note.txt"),
    ] {
        assert!(matches!(
            crate::notebook::materialize_draft_note(
                temp_hidden.path(),
                invalid,
                "Title",
                "Body",
                now,
            )
            .expect_err("invalid draft path"),
            NoteManagementError::InvalidPath { .. }
        ));
    }

    let temp_symlink = TempDir::new("manage-materialize-symlink");
    let external = TempDir::new("manage-materialize-external");
    external.mkdir("real");
    std::os::unix::fs::symlink(
        external.path().join("real"),
        temp_symlink.path().join("link"),
    )
    .unwrap();
    assert!(matches!(
        crate::notebook::materialize_draft_note(
            temp_symlink.path(),
            Path::new("link/note.md"),
            "Title",
            "Body",
            now,
        )
        .expect_err("symlink parent rejected"),
        NoteManagementError::InvalidPath { .. }
    ));
    assert!(!external.path().join("real/note.md").exists());
}
