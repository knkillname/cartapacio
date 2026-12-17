use super::{
    DeletedFile, DeletedPage, NoteManagementError, NotebookError, Page, create_folder, create_note,
    create_note_at_path, create_note_at_path_with_template, create_note_with_template,
    create_untitled_note, create_untitled_note_with_template, delete_page, move_page,
    next_unnamed_base, page_base_from_content, page_content_path, page_display_title,
    page_is_within, remap_base_path, remap_content_path, rename_page, restore_deleted_page,
    scan_notebook, slugify_title,
};
use crate::document::note::{load_note, save_new_note, save_note};
use crate::test_support::TempDir;
use chrono::{DateTime, FixedOffset};
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

fn timestamp(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).expect("valid timestamp")
}

fn page(name: &str, base: &str, has_content_file: bool, subpages: Vec<Page>) -> Page {
    Page {
        name: name.to_owned(),
        base_path: PathBuf::from(base),
        has_content_file,
        subpages,
    }
}

fn write_managed_note(temp: &TempDir, relative: &str, title: &str, body: &str) {
    temp.write(
        relative,
        &format!(
            "---\nmime: application/x-cartapacio-note\ntitle: {title}\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\nauthor:\n  name: Ada\n---\n{body}"
        ),
    );
}

#[test]
fn path_helpers_round_trip_and_remap_subtrees() {
    assert_eq!(
        page_content_path(Path::new("Projects/Plan")),
        PathBuf::from("Projects/Plan.md")
    );
    assert_eq!(
        page_base_from_content(Path::new("Projects/Plan.md")),
        Some(PathBuf::from("Projects/Plan"))
    );
    assert!(page_is_within(
        Path::new("Projects/2026"),
        Path::new("Projects")
    ));
    assert!(!page_is_within(
        Path::new("Projects2"),
        Path::new("Projects")
    ));
    assert_eq!(
        remap_base_path(
            Path::new("Projects/Plan"),
            Path::new("Projects"),
            Path::new("Work")
        ),
        Some(PathBuf::from("Work/Plan"))
    );
    assert_eq!(
        remap_content_path(
            Path::new("Projects/Plan.md"),
            Path::new("Projects"),
            Path::new("Work")
        ),
        Some(PathBuf::from("Work/Plan.md"))
    );
    assert_eq!(
        remap_content_path(
            Path::new("Other.md"),
            Path::new("Projects"),
            Path::new("Work")
        ),
        None
    );
}

fn write_marker_note_file(path: &Path, title: &str, body: &str) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(
        path,
        format!("---\nmime: application/x-cartapacio-note\ntitle: {title}\n---\n{body}"),
    )
    .unwrap();
}

#[test]
fn initial_page_base_matches_notebook_folder_name_and_slug() {
    let temp = TempDir::new("pages-initial");
    let root = temp.path().join("My Notebook");
    fs::create_dir_all(&root).unwrap();
    write_marker_note_file(&root.join("Other.md"), "Other", "# Other");

    let notebook = scan_notebook(&root).expect("scan succeeds");
    assert_eq!(notebook.initial_page_base(), None);

    write_marker_note_file(&root.join("my-notebook.md"), "Home", "# Home");
    let notebook = scan_notebook(&root).expect("scan succeeds");
    assert_eq!(
        notebook.initial_page_base(),
        Some(PathBuf::from("my-notebook"))
    );

    write_marker_note_file(&root.join("My Notebook.md"), "Exact", "# Exact");
    let notebook = scan_notebook(&root).expect("scan succeeds");
    assert_eq!(
        notebook.initial_page_base(),
        Some(PathBuf::from("My Notebook"))
    );

    let case_temp = TempDir::new("pages-initial-case");
    let case_root = case_temp.path().join("notes");
    fs::create_dir_all(&case_root).unwrap();
    write_marker_note_file(&case_root.join("Notes.md"), "Notes", "# Notes");
    let case_notebook = scan_notebook(&case_root).expect("scan succeeds");
    assert_eq!(
        case_notebook.initial_page_base(),
        Some(PathBuf::from("Notes"))
    );

    let implicit_temp = TempDir::new("pages-initial-implicit");
    let implicit_root = implicit_temp.path().join("Archive");
    fs::create_dir_all(&implicit_root).unwrap();
    write_marker_note_file(&implicit_root.join("Archive/Note.md"), "Note", "# Note");
    let implicit_notebook = scan_notebook(&implicit_root).expect("scan succeeds");
    assert_eq!(
        implicit_notebook.initial_page_base(),
        Some(PathBuf::from("Archive"))
    );
}

#[test]
fn scanner_merges_folder_and_sibling_file_into_one_page() {
    let temp = TempDir::new("pages-merge");
    write_managed_note(&temp, "Projects.md", "Projects", "# Projects");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "# Plan");
    write_managed_note(&temp, "Projects/2026/Q1.md", "Q1", "# Q1");

    let notebook = scan_notebook(temp.path()).expect("scan succeeds");
    assert_eq!(notebook.root, fs::canonicalize(temp.path()).unwrap());
    let expected = page(
        "Projects",
        "Projects",
        true,
        vec![page("Plan", "Projects/Plan", true, Vec::new())],
    );
    assert_eq!(notebook.pages.len(), 1);
    assert_eq!(notebook.pages[0].name, "Projects");
    assert!(notebook.pages[0].has_content_file);
    assert_eq!(
        notebook.pages[0].subpages,
        vec![
            page(
                "2026",
                "Projects/2026",
                false,
                vec![page("Q1", "Projects/2026/Q1", true, vec![])]
            ),
            page("Plan", "Projects/Plan", true, vec![]),
        ]
    );
    assert_eq!(expected.subpages.len(), 1);
}

#[test]
fn scanner_emits_implicit_directory_pages_and_ignores_other_entries() {
    let temp = TempDir::new("pages-ignore");
    write_managed_note(&temp, "Visible.md", "Visible", "note");
    temp.write("notes.txt", "ignored");
    temp.write(".hidden.md", "ignored");
    write_managed_note(&temp, ".hidden/Secret.md", "Secret", "ignored");
    temp.write("Assets/Logo.png", "ignored");
    temp.mkdir("Archive");
    let external = TempDir::new("external");
    write_marker_note_file(&external.path().join("Outside.md"), "Outside", "outside");
    symlink(
        external.path().join("Outside.md"),
        temp.path().join("Linked.md"),
    )
    .unwrap();
    symlink(external.path(), temp.path().join("LinkedFolder")).unwrap();

    let notebook = scan_notebook(temp.path()).expect("scan succeeds");
    assert_eq!(
        notebook.pages,
        vec![page("Visible", "Visible", true, Vec::new())]
    );
    assert_eq!(notebook.note_paths(), vec![PathBuf::from("Visible.md")]);
}

#[test]
fn pages_sort_case_insensitively_at_every_level() {
    let temp = TempDir::new("pages-order");
    write_managed_note(&temp, "beta.md", "beta", "b");
    write_managed_note(&temp, "Alpha.md", "Alpha", "a");
    write_managed_note(&temp, "zebra/Note.md", "Note", "z");
    write_managed_note(&temp, "Apple/Note.md", "Note", "a");
    write_managed_note(&temp, "beta/Note.md", "Note", "b");

    let notebook = scan_notebook(temp.path()).expect("scan succeeds");
    let names: Vec<&str> = notebook
        .pages
        .iter()
        .map(|entry| entry.name.as_str())
        .collect();
    assert_eq!(names, vec!["Alpha", "Apple", "beta", "zebra"]);
    let beta = &notebook.pages[2];
    assert!(beta.has_content_file);
    assert_eq!(beta.subpages[0].name, "Note");
}

#[test]
fn empty_notebook_and_asset_only_folders_have_no_pages() {
    let temp = TempDir::new("pages-empty");
    let notebook = scan_notebook(temp.path()).expect("scan succeeds");
    assert!(!notebook.has_pages());
    assert_eq!(notebook.pages, Vec::<Page>::new());
    let temp_implicit = TempDir::new("pages-implicit");
    temp_implicit.mkdir("Empty");
    temp_implicit.write("Empty/asset.png", "asset");
    let notebook = scan_notebook(temp_implicit.path()).expect("scan succeeds");
    assert!(!notebook.has_pages());
    assert_eq!(notebook.find_page(Path::new("Empty")), None);
}

#[test]
fn missing_unreadable_roots_and_nested_directories_error() {
    let temp = TempDir::new("pages-errors");
    let missing = temp.path().join("missing");
    assert!(matches!(
        scan_notebook(&missing).expect_err("missing"),
        NotebookError::Io { .. }
    ));
    let locked = temp.path().join("locked");
    fs::create_dir(&locked).unwrap();
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
    let result = scan_notebook(&locked);
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(matches!(
        result.expect_err("unreadable"),
        NotebookError::Io { .. }
    ));
}

#[test]
fn slugify_title_matches_contract() {
    assert_eq!(slugify_title("My First Note!"), "my-first-note");
    assert_eq!(slugify_title("Café / Déjà Vu"), "café-déjà-vu");
    assert_eq!(slugify_title("!!!"), "note");
    assert_eq!(slugify_title("A/B\\C"), "a-b-c");
}

#[test]
fn display_title_and_unnamed_allocator_follow_contract() {
    assert_eq!(
        page_display_title("My Page", Path::new("my-page")),
        "My Page"
    );
    assert_eq!(
        page_display_title("", Path::new("Projects/unnamed-page-3")),
        "Unnamed Page 3"
    );
    assert_eq!(page_display_title("", Path::new("Projects")), "Projects");
    assert_eq!(
        page_display_title("", Path::new("unnamed-page-0")),
        "unnamed-page-0"
    );
    assert_eq!(page_display_title("", Path::new("")), "Untitled");

    let temp = TempDir::new("pages-unnamed-allocate");
    let root_base = Path::new("");
    assert_eq!(
        next_unnamed_base(temp.path(), root_base, None).unwrap(),
        PathBuf::from("unnamed-page-1")
    );
    temp.write("unnamed-page-1.md", "");
    temp.mkdir("unnamed-page-2");
    assert_eq!(
        next_unnamed_base(temp.path(), root_base, None).unwrap(),
        PathBuf::from("unnamed-page-3")
    );
    fs::remove_file(temp.path().join("unnamed-page-1.md")).unwrap();
    assert_eq!(
        next_unnamed_base(temp.path(), root_base, None).unwrap(),
        PathBuf::from("unnamed-page-1")
    );
    temp.write("unnamed-page-1.md", "");
    assert_eq!(
        next_unnamed_base(temp.path(), root_base, Some(Path::new("unnamed-page-2"))).unwrap(),
        PathBuf::from("unnamed-page-2")
    );
    temp.mkdir("Parent");
    assert_eq!(
        next_unnamed_base(temp.path(), Path::new("Parent"), None).unwrap(),
        PathBuf::from("Parent/unnamed-page-1")
    );
}

#[test]
fn create_untitled_note_allocates_per_folder_and_omits_title() {
    let temp = TempDir::new("pages-untitled-create");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let first = create_untitled_note(temp.path(), Path::new(""), now).expect("first untitled");
    assert_eq!(first, PathBuf::from("unnamed-page-1.md"));
    let loaded = load_note(&temp.path().join(&first)).unwrap();
    assert_eq!(loaded.title, "");
    assert_eq!(loaded.body, "# Unnamed Page 1\n");
    assert_eq!(loaded.created, now);
    assert_eq!(loaded.updated, now);
    assert!(!loaded.metadata.contains_key("title"));

    let second = create_untitled_note(temp.path(), Path::new(""), now).expect("second untitled");
    assert_eq!(second, PathBuf::from("unnamed-page-2.md"));
    assert_eq!(
        load_note(&temp.path().join(&second)).unwrap().body,
        "# Unnamed Page 2\n"
    );

    temp.mkdir("Projects");
    let child =
        create_untitled_note(temp.path(), Path::new("Projects"), now).expect("child untitled");
    assert_eq!(child, PathBuf::from("Projects/unnamed-page-1.md"));
    assert_eq!(
        load_note(&temp.path().join(&child)).unwrap().body,
        "# Unnamed Page 1\n"
    );
    assert!(matches!(
        create_untitled_note(temp.path(), Path::new("Missing"), now).expect_err("missing parent"),
        NoteManagementError::SectionNotFound { .. }
    ));
}

#[test]
fn rename_to_empty_title_uses_placeholder_and_preserves_metadata() {
    let temp = TempDir::new("pages-rename-untitled");
    write_managed_note(&temp, "Projects.md", "Projects", "Root body");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan body");
    write_managed_note(&temp, "ref.md", "Ref", "See [Projects](Projects.md)");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let changed = rename_page(temp.path(), Path::new("Projects"), "", now).expect("clear title");
    assert_eq!(changed.old_base, PathBuf::from("Projects"));
    assert_eq!(changed.new_base, PathBuf::from("unnamed-page-1"));
    assert!(temp.path().join("unnamed-page-1.md").is_file());
    assert!(temp.path().join("unnamed-page-1/Plan.md").is_file());
    assert!(!temp.path().join("Projects.md").exists());
    let root_note = load_note(&temp.path().join("unnamed-page-1.md")).unwrap();
    assert_eq!(root_note.title, "");
    assert_eq!(root_note.body, "Root body");
    assert_eq!(root_note.updated, now);
    assert!(!root_note.metadata.contains_key("title"));
    assert_eq!(
        root_note.metadata.get("tags"),
        serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
            .unwrap()
            .get("tags")
    );
    assert_eq!(
        load_note(&temp.path().join("ref.md")).unwrap().body,
        "See [Projects](unnamed-page-1.md)"
    );

    let again =
        rename_page(temp.path(), Path::new("unnamed-page-1"), "", now).expect("already untitled");
    assert_eq!(again.new_base, PathBuf::from("unnamed-page-1"));
    assert!(temp.path().join("unnamed-page-1.md").is_file());

    temp.write("taken.md", "keep");
    assert!(matches!(
        rename_page(temp.path(), Path::new("unnamed-page-1"), "Taken", now).expect_err("collision"),
        NoteManagementError::AlreadyExists
    ));
    assert!(temp.path().join("unnamed-page-1/Plan.md").is_file());
}

#[test]
fn create_note_and_folder_create_pages_and_reject_collisions() {
    let temp = TempDir::new("pages-create");
    temp.mkdir("Projects");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let created =
        create_note(temp.path(), Path::new(""), "My First Note!", now).expect("create root note");
    assert_eq!(created, PathBuf::from("my-first-note.md"));
    let loaded = load_note(&temp.path().join(&created)).unwrap();
    assert_eq!(loaded.title, "My First Note!");
    assert_eq!(loaded.created, now);
    assert_eq!(loaded.updated, now);
    assert_eq!(loaded.body, "# My First Note!\n");

    let nested = create_note(
        temp.path(),
        Path::new("Projects"),
        "Areas/Home/My Plan",
        now,
    )
    .expect("create nested note");
    assert_eq!(nested, PathBuf::from("Projects/areas/home/my-plan.md"));
    assert!(temp.path().join("Projects/areas/home/my-plan.md").is_file());
    assert_eq!(
        load_note(&temp.path().join(&nested)).unwrap().body,
        "# My Plan\n"
    );
    let notebook = scan_notebook(temp.path()).unwrap();
    assert!(notebook.find_page(Path::new("Projects/areas")).is_some());
    assert!(
        !notebook
            .find_page(Path::new("Projects/areas"))
            .unwrap()
            .has_content_file
    );

    let folder =
        create_folder(temp.path(), Path::new("Projects"), "Archive/2026").expect("create folder");
    assert_eq!(folder, PathBuf::from("Projects/archive/2026"));
    assert!(temp.path().join(&folder).is_dir());
    assert!(!temp.path().join("Projects/archive/2026.md").exists());
    assert!(matches!(
        create_folder(temp.path(), Path::new("Projects"), "Archive/2026")
            .expect_err("folder collision"),
        NoteManagementError::AlreadyExists
    ));

    temp.write("existing.md", "keep");
    assert!(matches!(
        create_note(temp.path(), Path::new(""), "Existing", now).expect_err("file collision"),
        NoteManagementError::AlreadyExists
    ));
    temp.mkdir("implicit");
    assert!(matches!(
        create_note(temp.path(), Path::new(""), "Implicit", now)
            .expect_err("implicit page collision"),
        NoteManagementError::AlreadyExists
    ));
    temp.write("only-content.md", "content");
    assert!(matches!(
        create_folder(temp.path(), Path::new(""), "Only Content")
            .expect_err("content page collision"),
        NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("existing.md")).unwrap(),
        "keep"
    );
}

#[test]
fn create_note_uses_content_only_parent_page_and_creates_its_folder() {
    let temp = TempDir::new("pages-content-parent");
    write_managed_note(&temp, "Projects.md", "Projects", "content");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let created =
        create_note(temp.path(), Path::new("Projects"), "Plan", now).expect("create subpage");
    assert_eq!(created, PathBuf::from("Projects/plan.md"));
    assert!(temp.path().join("Projects").is_dir());
    assert_eq!(
        load_note(&temp.path().join(&created)).unwrap().body,
        "# Plan\n"
    );
    assert!(matches!(
        create_note(temp.path(), Path::new("Missing"), "Plan", now).expect_err("missing parent"),
        NoteManagementError::SectionNotFound { .. }
    ));
    assert!(matches!(
        create_note(temp.path(), Path::new("../outside"), "Plan", now).expect_err("escape"),
        NoteManagementError::InvalidPath { .. }
    ));
    assert!(matches!(
        create_note(temp.path(), Path::new(""), "   ", now).expect_err("empty"),
        NoteManagementError::EmptyTitle
    ));
    let long_component = "a".repeat(300);
    assert!(matches!(
        create_folder(
            temp.path(),
            Path::new(""),
            &format!("Parent/{long_component}")
        )
        .expect_err("long name"),
        NoteManagementError::Io { .. }
    ));
    assert!(!temp.path().join("parent").exists());
}

#[test]
fn rename_page_updates_title_and_moves_subtree() {
    let temp = TempDir::new("pages-rename");
    write_managed_note(&temp, "Projects.md", "Projects", "Root body");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan body");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let changed =
        rename_page(temp.path(), Path::new("Projects"), "Work", now).expect("rename succeeds");
    assert_eq!(changed.old_base, PathBuf::from("Projects"));
    assert_eq!(changed.new_base, PathBuf::from("work"));
    assert!(!temp.path().join("Projects.md").exists());
    assert!(!temp.path().join("Projects").exists());
    let root = load_note(&temp.path().join("work.md")).unwrap();
    assert_eq!(root.title, "Work");
    assert_eq!(root.body, "Root body");
    let child = load_note(&temp.path().join("work/Plan.md")).unwrap();
    assert_eq!(child.title, "Plan");
    assert_eq!(child.body, "Plan body");
    assert_eq!(
        root.metadata.get("tags"),
        serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
            .unwrap()
            .get("tags")
    );
}

#[test]
fn rename_implicit_page_keeps_it_implicit_and_rejects_collision() {
    let temp = TempDir::new("pages-rename-implicit");
    temp.mkdir("Archive");
    write_managed_note(&temp, "Archive/Old.md", "Old", "child");
    let changed = rename_page(
        temp.path(),
        Path::new("Archive"),
        "Old",
        timestamp("2026-12-14T12:00:00+00:00"),
    )
    .expect("rename implicit");
    assert_eq!(changed.new_base, PathBuf::from("old"));
    assert!(!temp.path().join("old.md").exists());
    assert!(temp.path().join("old/Old.md").is_file());
    temp.write("taken.md", "keep");
    assert!(matches!(
        rename_page(
            temp.path(),
            Path::new("old"),
            "Taken",
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("collision"),
        NoteManagementError::AlreadyExists
    ));
    assert!(temp.path().join("old/Old.md").is_file());
    assert_eq!(
        fs::read_to_string(temp.path().join("taken.md")).unwrap(),
        "keep"
    );
}

#[test]
fn move_page_moves_subtree_and_rejects_descendant_and_collision() {
    let temp = TempDir::new("pages-move");
    temp.mkdir("Destination");
    temp.mkdir("Destination/Child");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let moved = move_page(
        temp.path(),
        Path::new("Projects"),
        Path::new("Destination"),
        now,
    )
    .expect("move succeeds");
    assert_eq!(moved.new_base, PathBuf::from("Destination/Projects"));
    assert!(!temp.path().join("Projects.md").exists());
    assert!(!temp.path().join("Projects").exists());
    assert!(temp.path().join("Destination/Projects.md").is_file());
    assert!(temp.path().join("Destination/Projects/Plan.md").is_file());
    write_managed_note(&temp, "Destination/Projects/Child.md", "Child", "child");

    assert!(matches!(
        move_page(
            temp.path(),
            Path::new("Destination/Projects"),
            Path::new("Destination/Projects/Child"),
            now,
        )
        .expect_err("descendant"),
        NoteManagementError::MoveIntoDescendant
    ));
    temp.write("Destination/Taken.md", "taken");
    assert!(matches!(
        move_page(
            temp.path(),
            Path::new("Destination/Projects"),
            Path::new("Destination"),
            now,
        )
        .expect_err("move same parent"), // same location check fires first only if same name? destination/Taken different
        NoteManagementError::AlreadyExists | NoteManagementError::SameLocation
    ));
}

#[test]
fn move_page_to_content_only_page_creates_destination_folder() {
    let temp = TempDir::new("pages-move-content-parent");
    write_managed_note(&temp, "Parent.md", "Parent", "parent");
    write_managed_note(&temp, "Plan.md", "Plan", "body");
    let moved = move_page(
        temp.path(),
        Path::new("Plan"),
        Path::new("Parent"),
        timestamp("2026-12-14T12:00:00+00:00"),
    )
    .expect("move into content-only page");
    assert_eq!(moved.new_base, PathBuf::from("Parent/Plan"));
    assert!(temp.path().join("Parent/Plan.md").is_file());
}

#[test]
fn move_rolls_back_staged_items_when_destination_cannot_be_written() {
    let temp = TempDir::new("pages-move-rollback");
    temp.mkdir("Locked");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
    let locked = temp.path().join("Locked");
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
    let result = move_page(
        temp.path(),
        Path::new("Projects"),
        Path::new("Locked"),
        timestamp("2026-12-14T12:00:00+00:00"),
    );
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(matches!(
        result.expect_err("write fails"),
        NoteManagementError::Io { .. }
    ));
    assert_eq!(
        load_note(&temp.path().join("Projects.md")).unwrap().body,
        "Root"
    );
    assert_eq!(
        load_note(&temp.path().join("Projects/Plan.md"))
            .unwrap()
            .body,
        "Plan"
    );
    assert!(!temp.path().join("Locked/Projects.md").exists());
    assert!(!temp.path().join("Locked/Projects").exists());
}

#[test]
fn delete_failure_restores_content_and_keeps_subtree() {
    let temp = TempDir::new("pages-delete-failure");
    temp.mkdir("Projects");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
    let folder = temp.path().join("Projects");
    fs::set_permissions(&folder, fs::Permissions::from_mode(0o555)).unwrap();
    let result = delete_page(temp.path(), Path::new("Projects"));
    fs::set_permissions(&folder, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(matches!(
        result.expect_err("delete fails"),
        NoteManagementError::Io { .. }
    ));
    assert_eq!(
        load_note(&temp.path().join("Projects.md")).unwrap().body,
        "Root"
    );
    assert_eq!(
        load_note(&temp.path().join("Projects/Plan.md"))
            .unwrap()
            .body,
        "Plan"
    );
}

#[test]
fn delete_and_restore_page_subtree_with_conflict_and_unsupported_entry() {
    let temp = TempDir::new("pages-delete");
    write_managed_note(&temp, "Projects.md", "Projects", "Root");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "Plan");
    let root_before = fs::read(temp.path().join("Projects.md")).unwrap();
    let plan_before = fs::read(temp.path().join("Projects/Plan.md")).unwrap();
    let deleted = delete_page(temp.path(), Path::new("Projects")).expect("delete");
    assert_eq!(deleted.base_path, PathBuf::from("Projects"));
    assert_eq!(deleted.content_bytes, Some(root_before.clone()));
    assert_eq!(
        deleted.files,
        vec![DeletedFile {
            relative_path: PathBuf::from("Projects/Plan.md"),
            bytes: plan_before.clone(),
        }]
    );
    assert!(deleted.directories.contains(&PathBuf::from("Projects")));
    assert!(!temp.path().join("Projects.md").exists());
    assert!(!temp.path().join("Projects").exists());
    let restored = restore_deleted_page(temp.path(), &deleted).expect("restore");
    assert_eq!(restored, PathBuf::from("Projects"));
    assert_eq!(
        fs::read(temp.path().join("Projects.md")).unwrap(),
        root_before
    );
    assert_eq!(
        fs::read(temp.path().join("Projects/Plan.md")).unwrap(),
        plan_before
    );

    let deleted_again = delete_page(temp.path(), Path::new("Projects")).expect("delete again");
    temp.write("Projects.md", "occupied");
    assert!(matches!(
        restore_deleted_page(temp.path(), &deleted_again).expect_err("conflict"),
        NoteManagementError::AlreadyExists
    ));
    assert_eq!(
        fs::read_to_string(temp.path().join("Projects.md")).unwrap(),
        "occupied"
    );

    let temp_unsupported = TempDir::new("pages-delete-symlink");
    temp_unsupported.mkdir("Unsafe");
    let external = TempDir::new("external-unsafe");
    external.write("Outside.md", "keep");
    symlink(external.path(), temp_unsupported.path().join("Unsafe/link")).unwrap();
    assert!(matches!(
        delete_page(temp_unsupported.path(), Path::new("Unsafe")).expect_err("symlink"),
        NoteManagementError::UnsupportedEntry { .. }
    ));
    assert!(temp_unsupported.path().join("Unsafe/link").exists());
}

#[test]
fn rename_and_move_rewrite_links_and_report_failures() {
    let temp = TempDir::new("pages-links");
    temp.mkdir("locked");
    write_managed_note(&temp, "projects.md", "Projects", "Root");
    write_managed_note(&temp, "projects/plan.md", "Plan", "Plan");
    write_managed_note(
        &temp,
        "a.md",
        "A",
        "See [Root](projects.md) and [Plan](projects/plan.md)",
    );
    write_managed_note(&temp, "locked/ref.md", "Ref", "See [Root](../projects.md)");
    let locked = temp.path().join("locked");
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let change =
        rename_page(temp.path(), Path::new("projects"), "Work", now).expect("rename succeeds");
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
    assert_eq!(change.new_base, PathBuf::from("work"));
    assert_eq!(change.rewrite_errors.len(), 1);
    assert_eq!(
        change.rewrite_errors[0].note_path,
        PathBuf::from("locked/ref.md")
    );
    assert_eq!(
        load_note(&temp.path().join("a.md")).unwrap().body,
        "See [Root](work.md) and [Plan](work/plan.md)"
    );
    assert_eq!(
        load_note(&temp.path().join("locked/ref.md")).unwrap().body,
        "See [Root](../projects.md)"
    );
}

#[test]
fn create_note_at_path_creates_folders_and_rejects_collisions() {
    let temp = TempDir::new("pages-create-path");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let created = create_note_at_path(
        temp.path(),
        Path::new("Journal/2026/12/2026-12-14.md"),
        "2026-12-14",
        now,
    )
    .expect("create");
    assert_eq!(created, PathBuf::from("Journal/2026/12/2026-12-14.md"));
    assert!(temp.path().join("Journal/2026/12/2026-12-14.md").is_file());
    assert_eq!(
        load_note(&temp.path().join(&created)).unwrap().body,
        "# 2026-12-14\n"
    );
    temp.write("existing.md", "keep");
    temp.mkdir("implicit");
    for path in [
        Path::new("../escape.md"),
        Path::new("/absolute/note.md"),
        Path::new(".hidden/note.md"),
        Path::new("notes.txt"),
    ] {
        assert!(matches!(
            create_note_at_path(temp.path(), path, "Title", now).expect_err("invalid"),
            NoteManagementError::InvalidPath { .. }
        ));
    }
    assert!(matches!(
        create_note_at_path(temp.path(), Path::new("existing.md"), "Title", now)
            .expect_err("collision"),
        NoteManagementError::AlreadyExists
    ));
    assert!(matches!(
        create_note_at_path(temp.path(), Path::new("implicit.md"), "Title", now)
            .expect_err("implicit collision"),
        NoteManagementError::AlreadyExists
    ));
    let cleanup_temp = TempDir::new("pages-create-path-cleanup");
    let long_component = "a".repeat(300);
    let relative = PathBuf::from(format!("Journal/{long_component}/note.md"));
    assert!(matches!(
        create_note_at_path(cleanup_temp.path(), &relative, "Note", now).expect_err("long"),
        NoteManagementError::Io { .. }
    ));
    assert!(!cleanup_temp.path().join("Journal").exists());
}

#[test]
fn new_titles_with_line_breaks_stay_on_one_heading_line() {
    let temp = TempDir::new("pages-heading-line-breaks");
    let now = timestamp("2026-12-14T10:00:00+00:00");
    let created = create_note_at_path(
        temp.path(),
        Path::new("multiline.md"),
        "Line one\r\nLine two\nLine three",
        now,
    )
    .expect("create note");
    let loaded = load_note(&temp.path().join(&created)).unwrap();
    assert_eq!(loaded.body, "# Line one Line two Line three\n");
}

#[test]
fn rename_preserves_existing_body_heading() {
    let temp = TempDir::new("pages-rename-heading");
    write_managed_note(&temp, "Old.md", "Old Title", "# Old Title\n\nBody");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let changed = rename_page(temp.path(), Path::new("Old"), "New Title", now).expect("rename");
    assert_eq!(changed.new_base, PathBuf::from("new-title"));
    let renamed = load_note(&temp.path().join("new-title.md")).unwrap();
    assert_eq!(renamed.title, "New Title");
    assert_eq!(renamed.body, "# Old Title\n\nBody");
}

#[test]
fn opening_and_moving_existing_note_keep_body_without_retrofitting_heading() {
    let temp = TempDir::new("pages-move-existing-body");
    write_managed_note(
        &temp,
        "Existing.md",
        "Existing",
        "Existing body without heading\n",
    );
    temp.mkdir("Destination");
    let source = temp.path().join("Existing.md");
    let before = fs::read(&source).unwrap();
    let loaded = load_note(&source).unwrap();
    assert_eq!(loaded.body, "Existing body without heading\n");

    move_page(
        temp.path(),
        Path::new("Existing"),
        Path::new("Destination"),
        timestamp("2026-12-14T12:00:00+00:00"),
    )
    .expect("move succeeds");
    let moved = temp.path().join("Destination/Existing.md");
    assert_eq!(
        load_note(&moved).unwrap().body,
        "Existing body without heading\n"
    );
    assert_eq!(fs::read(&moved).unwrap(), before);
}

#[test]
fn existing_note_saves_and_draft_materialization_keep_body_unchanged() {
    let temp = TempDir::new("pages-existing-body");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    temp.write(
        "Existing.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Existing\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-01T00:00:00+00:00\n---\nOriginal body\n",
    );
    let existing_path = temp.path().join("Existing.md");
    let mut note = load_note(&existing_path).unwrap();
    note.body = "Edited body".to_owned();
    save_note(&existing_path, &mut note, now).expect("save existing note");
    let saved = load_note(&existing_path).unwrap();
    assert_eq!(saved.body, "Edited body");

    let draft_path = temp.path().join("Archive.md");
    let draft =
        save_new_note(&draft_path, "Archive", "Draft body", now).expect("materialize draft");
    assert_eq!(draft.body, "Draft body");
    assert_eq!(load_note(&draft_path).unwrap().body, "Draft body");
}

#[test]
fn page_creation_appends_template_body_after_automatic_title_heading() {
    let temp = TempDir::new("pages-template-body");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let template = Some("## Notes\n\n- [ ] Review\n");

    let note_path =
        create_note_with_template(temp.path(), Path::new(""), "Project Plan", now, template)
            .expect("create note with template");
    let note = load_note(&temp.path().join(&note_path)).unwrap();
    assert_eq!(note.title, "Project Plan");
    assert_eq!(note.body, "# Project Plan\n\n## Notes\n\n- [ ] Review\n");

    let untitled = create_untitled_note_with_template(temp.path(), Path::new(""), now, template)
        .expect("create untitled with template");
    let draft = load_note(&temp.path().join(&untitled)).unwrap();
    assert_eq!(draft.title, "");
    assert_eq!(draft.body, "# Unnamed Page 1\n\n## Notes\n\n- [ ] Review\n");

    let nested = create_note_at_path_with_template(
        temp.path(),
        Path::new("Projects/Subpage.md"),
        "Subpage",
        now,
        template,
    )
    .expect("create at path with template");
    let nested_note = load_note(&temp.path().join(&nested)).unwrap();
    assert_eq!(nested_note.body, "# Subpage\n\n## Notes\n\n- [ ] Review\n");

    let heading_only =
        create_note(temp.path(), Path::new(""), "Plain Page", now).expect("heading only");
    let plain = load_note(&temp.path().join(&heading_only)).unwrap();
    assert_eq!(plain.body, "# Plain Page\n");

    let blank = create_untitled_note_with_template(temp.path(), Path::new(""), now, Some(" \n\t"))
        .expect("blank template creates heading only");
    let blank_note = load_note(&temp.path().join(&blank)).unwrap();
    assert_eq!(blank_note.body, "# Unnamed Page 2\n");
}

#[test]
fn restore_rejects_invalid_snapshot_paths() {
    let temp = TempDir::new("pages-restore-security");
    let snapshot = DeletedPage {
        base_path: PathBuf::from("../evil"),
        content_bytes: Some(b"evil".to_vec()),
        directories: Vec::new(),
        files: Vec::new(),
    };
    assert!(matches!(
        restore_deleted_page(temp.path(), &snapshot).expect_err("unsafe"),
        NoteManagementError::InvalidPath { .. }
    ));
}

mod manage;
mod scanning;
