//! Unit tests for page resource ownership and name helpers.

use std::fs;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::document::note::load_note;

use super::{
    add_resources, asset_full_path, bundle_path, collision_safe_name, collision_safe_name_in_dir,
    delete_resource, ensure_page_materialized, is_supported_image, list_resources, rename_resource,
    rename_resource_with_ignored, restore_deleted_resource,
};
use crate::notebook::{Page, scan_notebook};
use crate::test_support::TempDir;

fn page(name: &str, base: &str, has_content_file: bool, subpages: Vec<Page>) -> Page {
    Page {
        name: name.to_owned(),
        base_path: PathBuf::from(base),
        has_content_file,
        subpages,
    }
}

fn timestamp(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).expect("valid timestamp")
}

fn marker_note(temp: &TempDir, relative: &str, title: &str) {
    temp.write(
        relative,
        &format!("---\nmime: application/x-cartapacio-note\ntitle: {title}\n---\n# {title}\n"),
    );
}

#[test]
fn lists_owned_assets_recursively_and_excludes_subpages() {
    let temp = TempDir::new("resources-list");
    marker_note(&temp, "X.md", "X");
    temp.write("X/foo.jpg", "jpg");
    temp.write("X/diagrams/flow.svg", "svg");
    temp.write("X/notes.md", "plain markdown asset");
    marker_note(&temp, "X/Plan.md", "Plan");
    temp.write("X/Plan/budget.csv", "csv");
    temp.write("X/Plan/Plan/assets/chart.png", "png");
    temp.write("X.jpg", "unmanaged sibling");

    let notebook = scan_notebook(temp.path()).unwrap();
    let x = notebook.find_page(Path::new("X")).unwrap();
    assert_eq!(
        list_resources(temp.path(), x, &[]).unwrap(),
        vec![
            PathBuf::from("diagrams/flow.svg"),
            PathBuf::from("foo.jpg"),
            PathBuf::from("notes.md"),
        ]
    );
    let plan = notebook.find_page(Path::new("X/Plan")).unwrap();
    assert_eq!(
        list_resources(temp.path(), plan, &[]).unwrap(),
        vec![
            PathBuf::from("budget.csv"),
            PathBuf::from("Plan/assets/chart.png"),
        ]
    );
}

#[test]
fn pending_page_owns_its_directory_and_unmanaged_files_are_excluded() {
    let temp = TempDir::new("resources-pending");
    marker_note(&temp, "Journal/2026/Note.md", "Note");
    temp.write("Journal/2026/cover.png", "cover");
    temp.write("pictures/loose.png", "loose");
    let notebook = scan_notebook(temp.path()).unwrap();
    let journal = notebook.find_page(Path::new("Journal")).unwrap();
    assert!(journal.is_pending());
    assert_eq!(
        list_resources(temp.path(), journal, &[]).unwrap(),
        Vec::<PathBuf>::new()
    );
    let pending_year = notebook.find_page(Path::new("Journal/2026")).unwrap();
    assert!(pending_year.is_pending());
    assert_eq!(
        list_resources(temp.path(), pending_year, &[]).unwrap(),
        vec![PathBuf::from("cover.png")]
    );
    assert!(notebook.find_page(Path::new("pictures")).is_none());
    assert_eq!(
        page("pictures", "pictures", false, Vec::new()).subpages,
        Vec::new()
    );
    assert_eq!(
        asset_full_path(
            Path::new("/root"),
            Path::new("Journal"),
            Path::new("cover.png")
        ),
        Path::new("/root/Journal/cover.png")
    );
    assert_eq!(
        bundle_path(Path::new("/root"), Path::new("Journal")),
        Path::new("/root/Journal")
    );
}

#[test]
fn listing_skips_hidden_symlinks_and_ignored_folders() {
    let temp = TempDir::new("resources-ignore");
    marker_note(&temp, "X.md", "X");
    temp.write("X/visible.png", "ok");
    temp.write("X/.hidden.png", "hidden");
    temp.write("X/Archive/old.png", "ignored");
    temp.write("X/Drafts/draft.png", "ignored");
    let external = TempDir::new("resources-external");
    external.write("outside.png", "outside");
    symlink(
        external.path().join("outside.png"),
        temp.path().join("X/link.png"),
    )
    .unwrap();
    let notebook = scan_notebook(temp.path()).unwrap();
    let x = notebook.find_page(Path::new("X")).unwrap();
    assert_eq!(
        list_resources(
            temp.path(),
            x,
            &[PathBuf::from("X/Archive"), PathBuf::from("X/Drafts")]
        )
        .unwrap(),
        vec![PathBuf::from("visible.png")]
    );
}

#[test]
fn collision_safe_names_suffix_before_extension() {
    let existing = vec![
        "photo.jpg".to_owned(),
        "photo-2.jpg".to_owned(),
        "notes".to_owned(),
    ];
    assert_eq!(collision_safe_name("other.jpg", &existing), "other.jpg");
    assert_eq!(collision_safe_name("photo.jpg", &existing), "photo-3.jpg");
    assert_eq!(collision_safe_name("notes", &existing), "notes-2");

    let temp = TempDir::new("resources-collide");
    temp.write("photo.jpg", "existing");
    assert_eq!(
        collision_safe_name_in_dir(temp.path(), "photo.jpg").unwrap(),
        "photo-2.jpg"
    );
    assert_eq!(
        collision_safe_name_in_dir(&temp.path().join("missing"), "photo.jpg").unwrap(),
        "photo.jpg"
    );
}

#[test]
fn supported_image_extensions_are_recognized_case_insensitively() {
    for name in ["a.png", "a.JPG", "a.jpeg", "a.gif", "a.svg", "a.WebP"] {
        assert!(is_supported_image(Path::new(name)), "{name}");
    }
    assert!(!is_supported_image(Path::new("a.pdf")));
    assert!(!is_supported_image(Path::new("a")));
}

fn note_file(temp: &TempDir, relative: &str, title: &str, body: &str) {
    temp.write(
        relative,
        &format!("---\nmime: application/x-cartapacio-note\ntitle: {title}\n---\n{body}"),
    );
}

#[test]
fn add_resources_copies_with_collision_safe_names_and_lazy_bundle() {
    let temp = TempDir::new("resources-add");
    note_file(&temp, "X.md", "X", "Body");
    let source_a = TempDir::new("resources-add-source-a");
    source_a.write("photo.jpg", "first photo");
    let source_b = TempDir::new("resources-add-source-b");
    source_b.write("photo.jpg", "second photo");
    temp.write("X/photo.jpg", "existing photo");
    let now = timestamp("2026-12-15T10:00:00+00:00");

    let result = add_resources(
        temp.path(),
        Path::new("X"),
        &[
            source_a.path().join("photo.jpg"),
            source_b.path().join("photo.jpg"),
        ],
        now,
    )
    .expect("add resources");
    assert!(!result.materialized);
    assert_eq!(
        result.added,
        vec![PathBuf::from("photo-2.jpg"), PathBuf::from("photo-3.jpg")]
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("X/photo.jpg")).unwrap(),
        "existing photo"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("X/photo-2.jpg")).unwrap(),
        "first photo"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("X/photo-3.jpg")).unwrap(),
        "second photo"
    );
    assert_eq!(
        fs::read_to_string(source_a.path().join("photo.jpg")).unwrap(),
        "first photo"
    );

    note_file(&temp, "Lazy.md", "Lazy", "Body");
    let single = TempDir::new("resources-add-single");
    single.write("report.pdf", "pdf");
    let added = add_resources(
        temp.path(),
        Path::new("Lazy"),
        &[single.path().join("report.pdf")],
        now,
    )
    .expect("lazy bundle");
    assert_eq!(added.added, vec![PathBuf::from("report.pdf")]);
    assert!(temp.path().join("Lazy/report.pdf").is_file());
}

#[test]
fn add_to_pending_page_materializes_marker_note_before_copy() {
    let temp = TempDir::new("resources-add-pending");
    note_file(&temp, "Journal/2026/Note.md", "Note", "Body");
    let source = TempDir::new("resources-add-pending-source");
    source.write("cover.png", "cover");
    let now = timestamp("2026-12-15T10:00:00+00:00");
    let result = add_resources(
        temp.path(),
        Path::new("Journal"),
        &[source.path().join("cover.png")],
        now,
    )
    .expect("add pending");
    assert!(result.materialized);
    let raw = fs::read_to_string(temp.path().join("Journal.md")).unwrap();
    assert!(raw.contains("mime: application/x-cartapacio-note"));
    assert!(raw.contains("title: Journal"));
    assert_eq!(
        fs::read_to_string(temp.path().join("Journal/cover.png")).unwrap(),
        "cover"
    );
}

#[test]
fn add_rejects_invalid_sources_and_cleans_created_bundle_on_failure() {
    let temp = TempDir::new("resources-add-invalid");
    note_file(&temp, "X.md", "X", "Body");
    let now = timestamp("2026-12-15T10:00:00+00:00");
    let missing = temp.path().join("missing.png");
    assert!(matches!(
        add_resources(temp.path(), Path::new("X"), &[missing], now).expect_err("missing source"),
        crate::notebook::NoteManagementError::Io { .. }
    ));
    assert!(!temp.path().join("X").exists());

    temp.write(".hidden.png", "hidden");
    assert!(matches!(
        add_resources(
            temp.path(),
            Path::new("X"),
            &[temp.path().join(".hidden.png")],
            now,
        )
        .expect_err("hidden source"),
        crate::notebook::NoteManagementError::InvalidPath { .. }
    ));
    assert!(!temp.path().join("X").exists());
}

#[test]
fn rename_resource_moves_asset_rewrites_links_and_rejects_collisions() {
    let temp = TempDir::new("resources-rename");
    note_file(
        &temp,
        "X.md",
        "X",
        "![Diagram](X/diagram.svg) and [Fig](X/diagram.svg)\n",
    );
    note_file(&temp, "Other.md", "Other", "[D](X/diagram.svg)\n");
    temp.write("X/diagram.svg", "<svg/>");
    temp.write("X/figure.svg", "existing");
    let now = timestamp("2026-12-15T10:00:00+00:00");

    assert!(matches!(
        rename_resource(
            temp.path(),
            Path::new("X"),
            Path::new("diagram.svg"),
            "figure.svg",
            now,
        )
        .expect_err("collision"),
        crate::notebook::NoteManagementError::AlreadyExists
    ));
    assert!(temp.path().join("X/diagram.svg").is_file());
    assert_eq!(
        load_note(&temp.path().join("X.md")).unwrap().body,
        "![Diagram](X/diagram.svg) and [Fig](X/diagram.svg)\n"
    );

    assert!(matches!(
        rename_resource(
            temp.path(),
            Path::new("X"),
            Path::new("diagram.svg"),
            "missing/flow.svg",
            now,
        )
        .expect_err("missing destination parent"),
        crate::notebook::NoteManagementError::SectionNotFound { .. }
    ));
    assert!(temp.path().join("X/diagram.svg").is_file());
    let change = rename_resource(
        temp.path(),
        Path::new("X"),
        Path::new("diagram.svg"),
        "figure-2.svg",
        now,
    )
    .expect("rename root asset");
    assert_eq!(change.old_path, PathBuf::from("diagram.svg"));
    assert_eq!(change.new_path, PathBuf::from("figure-2.svg"));
    assert_eq!(change.rewrite_errors, Vec::new());
    assert!(!temp.path().join("X/diagram.svg").exists());
    assert!(temp.path().join("X/figure-2.svg").is_file());
    assert_eq!(
        load_note(&temp.path().join("X.md")).unwrap().body,
        "![Diagram](X/figure-2.svg) and [Fig](X/figure-2.svg)\n"
    );
    assert_eq!(
        load_note(&temp.path().join("Other.md")).unwrap().body,
        "[D](X/figure-2.svg)\n"
    );

    temp.write("X/diagrams/flow.svg", "flow");
    let nested = rename_resource(
        temp.path(),
        Path::new("X"),
        Path::new("diagrams/flow.svg"),
        "chart.svg",
        now,
    )
    .expect("nested rename keeps directory");
    assert_eq!(nested.new_path, PathBuf::from("diagrams/chart.svg"));
    assert!(temp.path().join("X/diagrams/chart.svg").is_file());
    assert!(!temp.path().join("X/diagrams/flow.svg").exists());
}

#[test]
fn delete_restore_preserves_exact_bytes_conflicts_and_materializes_pending() {
    let temp = TempDir::new("resources-delete");
    note_file(&temp, "X.md", "X", "Body");
    let bytes = [0_u8, 1, 2, 255];
    temp.mkdir("X");
    fs::write(temp.path().join("X/photo.jpg"), bytes).unwrap();
    let now = timestamp("2026-12-15T10:00:00+00:00");
    let deleted =
        delete_resource(temp.path(), Path::new("X"), Path::new("photo.jpg"), now).expect("delete");
    assert_eq!(deleted.bytes, bytes);
    assert!(!temp.path().join("X/photo.jpg").exists());
    let restored = restore_deleted_resource(temp.path(), &deleted).expect("restore");
    assert_eq!(restored, PathBuf::from("photo.jpg"));
    assert_eq!(fs::read(temp.path().join("X/photo.jpg")).unwrap(), bytes);

    let deleted_again = delete_resource(temp.path(), Path::new("X"), Path::new("photo.jpg"), now)
        .expect("delete again");
    temp.write("X/photo.jpg", "occupying");
    assert!(matches!(
        restore_deleted_resource(temp.path(), &deleted_again).expect_err("conflict"),
        crate::notebook::NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("X/photo.jpg")).unwrap(),
        "occupying"
    );

    note_file(&temp, "Journal/2026/Note.md", "Note", "Body");
    temp.write("Journal/2026/cover.png", "cover");
    let pending = delete_resource(
        temp.path(),
        Path::new("Journal"),
        Path::new("2026/cover.png"),
        now,
    )
    .expect("pending delete");
    assert!(temp.path().join("Journal.md").is_file());
    let raw = fs::read_to_string(temp.path().join("Journal.md")).unwrap();
    assert!(raw.contains("mime: application/x-cartapacio-note"));
    restore_deleted_resource(temp.path(), &pending).expect("pending restore");
    assert_eq!(
        fs::read_to_string(temp.path().join("Journal/2026/cover.png")).unwrap(),
        "cover"
    );
}

#[test]
fn add_to_pending_page_rolls_back_materialization_when_copy_fails() {
    let temp = TempDir::new("resources-add-pending-rollback");
    note_file(&temp, "Journal/2026/Note.md", "Note", "Body");
    let source = TempDir::new("resources-add-pending-rollback-source");
    source.write("cover.png", "cover");
    let journal = temp.path().join("Journal");
    fs::set_permissions(&journal, fs::Permissions::from_mode(0o555)).unwrap();
    let result = add_resources(
        temp.path(),
        Path::new("Journal"),
        &[source.path().join("cover.png")],
        timestamp("2026-12-15T10:00:00+00:00"),
    );
    fs::set_permissions(&journal, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(matches!(
        result.expect_err("read-only bundle rejects copy"),
        crate::notebook::NoteManagementError::Io { .. }
    ));
    assert!(!temp.path().join("Journal.md").exists());
    assert!(!journal.join("cover.png").exists());
}

#[test]
fn rename_resource_with_ignored_leaves_ignored_notes_unchanged() {
    let temp = TempDir::new("resources-rename-ignored");
    note_file(&temp, "X.md", "X", "[Old](X/old.svg)\n");
    note_file(&temp, "Archive/ref.md", "Ref", "[Old](../X/old.svg)\n");
    temp.write("X/old.svg", "<svg/>");
    let before = fs::read(temp.path().join("Archive/ref.md")).unwrap();
    let change = rename_resource_with_ignored(
        temp.path(),
        Path::new("X"),
        Path::new("old.svg"),
        "new.svg",
        timestamp("2026-12-15T10:00:00+00:00"),
        &[PathBuf::from("Archive")],
    )
    .expect("rename with ignored");
    assert_eq!(change.rewrite_errors, Vec::new());
    assert_eq!(
        load_note(&temp.path().join("X.md")).unwrap().body,
        "[Old](X/new.svg)\n"
    );
    assert_eq!(
        fs::read(temp.path().join("Archive/ref.md")).unwrap(),
        before
    );
}

#[test]
fn materialization_rejects_non_note_collisions_without_overwriting() {
    let temp = TempDir::new("resources-materialize-collision");
    temp.write("X.md", "plain markdown");
    temp.write("X/photo.png", "photo");
    assert!(matches!(
        ensure_page_materialized(
            temp.path(),
            Path::new("X"),
            timestamp("2026-12-15T10:00:00+00:00"),
        )
        .expect_err("non-note collision"),
        crate::notebook::NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("X.md")).unwrap(),
        "plain markdown"
    );
}
