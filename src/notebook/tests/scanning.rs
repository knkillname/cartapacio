//! Scanning tests for marker-valid pages, bundles, pending pages, and exclusions.

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use super::{page, write_managed_note};
use crate::notebook::{Page, scan_notebook, scan_notebook_with_ignored};
use crate::test_support::TempDir;

#[test]
fn scanner_recognizes_marker_valid_bundles_and_transparent_asset_folders() {
    let temp = TempDir::new("scan-bundle-assets");
    write_managed_note(&temp, "X.md", "X", "# X\n");
    temp.write("X/diagrams/flow.svg", "<svg/>");
    temp.write("X/notes.md", "# plain markdown asset\n");
    temp.write("X/Plan.md", "# missing marker\n");
    write_managed_note(&temp, "X/Real.md", "Real", "Body");
    temp.write("X/Real/budget.csv", "a,b\n");
    temp.write("X/Real/Plan/asset.png", "png");
    temp.write("loose.png", "unmanaged");
    temp.write("pictures/logo.png", "unmanaged");

    let notebook = scan_notebook(temp.path()).unwrap();
    assert_eq!(
        notebook.pages,
        vec![page(
            "X",
            "X",
            true,
            vec![page("Real", "X/Real", true, Vec::new())]
        )]
    );
    assert_eq!(
        notebook.note_paths(),
        vec![PathBuf::from("X.md"), PathBuf::from("X/Real.md")]
    );
}

#[test]
fn scanner_emits_pending_pages_for_intermediate_directories_with_pages() {
    let temp = TempDir::new("scan-pending");
    write_managed_note(&temp, "Journal/2026/12/2026-12-17.md", "Day", "Body");
    temp.mkdir("Empty");
    temp.write("Assets/picture.png", "png");

    let notebook = scan_notebook(temp.path()).unwrap();
    assert_eq!(
        notebook.pages,
        vec![page(
            "Journal",
            "Journal",
            false,
            vec![page(
                "2026",
                "Journal/2026",
                false,
                vec![page(
                    "12",
                    "Journal/2026/12",
                    false,
                    vec![page(
                        "2026-12-17",
                        "Journal/2026/12/2026-12-17",
                        true,
                        Vec::new()
                    )]
                )]
            )]
        )]
    );
    assert!(
        notebook
            .find_page(Path::new("Journal"))
            .unwrap()
            .is_pending()
    );
    assert!(notebook.find_page(Path::new("Empty")).is_none());
    assert!(notebook.find_page(Path::new("Assets")).is_none());
}

#[test]
fn scanner_merges_marker_page_with_same_named_bundle_folder() {
    let temp = TempDir::new("scan-merge");
    write_managed_note(&temp, "Projects.md", "Projects", "# Projects\n");
    write_managed_note(&temp, "Projects/Plan.md", "Plan", "# Plan\n");
    temp.write("Projects/diagram.svg", "<svg/>");
    write_managed_note(&temp, "Projects/2026/Q1.md", "Q1", "# Q1\n");

    let notebook = scan_notebook(temp.path()).unwrap();
    assert_eq!(
        notebook.pages,
        vec![page(
            "Projects",
            "Projects",
            true,
            vec![
                page(
                    "2026",
                    "Projects/2026",
                    false,
                    vec![page("Q1", "Projects/2026/Q1", true, Vec::new())]
                ),
                page("Plan", "Projects/Plan", true, Vec::new()),
            ]
        )]
    );
}

#[test]
fn scanner_ignores_non_note_markdown_hidden_symlinks_and_ignored_folders() {
    let temp = TempDir::new("scan-exclude");
    write_managed_note(&temp, "Visible.md", "Visible", "Body");
    temp.write("Plain.md", "# Plain\n");
    temp.write("Malformed.md", "---\ntitle: [bad\n---\nBody\n");
    temp.write("Wrong.md", "---\nmime: text/markdown\n---\nBody\n");
    temp.write(".hidden.md", "hidden");
    write_managed_note(&temp, ".hidden/Secret.md", "Secret", "Body");
    write_managed_note(&temp, "Archive/Old.md", "Old", "Body");
    write_managed_note(&temp, "Projects/Drafts/Draft.md", "Draft", "Body");
    write_managed_note(&temp, "Projects/Keep.md", "Keep", "Body");
    let external = TempDir::new("scan-external");
    write_managed_note(&external, "Outside.md", "Outside", "Body");
    symlink(
        external.path().join("Outside.md"),
        temp.path().join("Linked.md"),
    )
    .unwrap();
    symlink(external.path(), temp.path().join("LinkedFolder")).unwrap();

    let notebook = scan_notebook_with_ignored(
        temp.path(),
        &[PathBuf::from("Archive"), PathBuf::from("Projects/Drafts")],
    )
    .unwrap();
    assert_eq!(
        notebook.pages,
        vec![
            page(
                "Projects",
                "Projects",
                false,
                vec![page("Keep", "Projects/Keep", true, Vec::new())]
            ),
            page("Visible", "Visible", true, Vec::new()),
        ]
    );
    assert_eq!(
        notebook.note_paths(),
        vec![
            PathBuf::from("Projects/Keep.md"),
            PathBuf::from("Visible.md")
        ]
    );
}

#[test]
fn temporary_files_and_nested_asset_folders_do_not_become_pages() {
    let temp = TempDir::new("scan-nested-assets");
    write_managed_note(&temp, "Root.md", "Root", "Body");
    temp.write("Root/One/Two/asset.bin", "bin");
    temp.write("Root/One/Two/notes.md", "---\ntitle: Not a note\n---\nBody");
    let notebook = scan_notebook(temp.path()).unwrap();
    assert_eq!(notebook.pages, vec![page("Root", "Root", true, Vec::new())]);
    assert_eq!(notebook.find_page(Path::new("Root/One/Two")), None);
}

#[test]
fn deep_pending_chain_and_empty_notebook_contract() {
    let empty = TempDir::new("scan-empty");
    let notebook = scan_notebook(empty.path()).unwrap();
    assert!(!notebook.has_pages());
    assert_eq!(notebook.pages, Vec::<Page>::new());

    let temp = TempDir::new("scan-deep-pending");
    write_managed_note(&temp, "A/B/C/Leaf.md", "Leaf", "Body");
    temp.write("A/asset.txt", "asset");
    let notebook = scan_notebook(temp.path()).unwrap();
    let a = notebook.find_page(Path::new("A")).unwrap();
    assert!(!a.has_content_file);
    assert_eq!(a.subpages.len(), 1);
    assert_eq!(a.subpages[0].name, "B");
    assert_eq!(a.subpages[0].subpages[0].name, "C");
    assert_eq!(
        a.subpages[0].subpages[0].subpages[0].base_path,
        Path::new("A/B/C/Leaf")
    );
    assert!(!temp.path().join("A.md").exists());
    assert!(!temp.path().join("A/B.md").exists());
    assert!(!temp.path().join("A/B/C.md").exists());

    let _ = fs::metadata(temp.path().join("A/B/C/Leaf.md")).unwrap();
    let _ = Path::new("A");
}
