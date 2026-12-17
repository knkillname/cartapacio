use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use chrono::DateTime;

use super::{PageInformation, PageInformationCapability, PageLink, compute_page_information};
use crate::capabilities::{
    Capability, FeatureSet, PageContext, PageDetailAction, RequestedPreferences, descriptor_for,
    registry_descriptors,
};
use crate::document::markdown::parse_markdown;
use crate::document::note::{Note, load_note, save_new_note_file, save_note};
use crate::notebook::{rename_page, scan_notebook};
use crate::test_support::TempDir;

fn timestamp() -> DateTime<chrono::FixedOffset> {
    DateTime::parse_from_rfc3339("2026-12-15T10:00:00+00:00").unwrap()
}

fn write_note(temp: &TempDir, relative: &str, title: &str, body: &str, tags: Option<&[&str]>) {
    let path = temp.path().join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    let mut note = Note::new(title, body, timestamp());
    if let Some(tags) = tags {
        let tags: Vec<String> = tags.iter().map(|tag| (*tag).to_owned()).collect();
        assert!(note.set_tags(&tags));
    }
    save_new_note_file(&path, &note).unwrap();
}

fn info_for(temp: &TempDir, relative: &str) -> PageInformation {
    let root = temp.path().canonicalize().unwrap();
    let notebook = scan_notebook(&root).unwrap();
    let note = load_note(&root.join(relative)).unwrap();
    let document = parse_markdown(&note.body);
    let relative_path = PathBuf::from(relative);
    let context = PageContext {
        document: &document,
        relative_path: Some(&relative_path),
        note: Some(&note),
        notebook_root: Some(&root),
        notebook: Some(&notebook),
    };
    compute_page_information(&context)
}

fn details_for(
    temp: &TempDir,
    relative: &str,
    enabled: bool,
) -> Vec<crate::capabilities::PageDetail> {
    let root = temp.path().canonicalize().unwrap();
    let notebook = scan_notebook(&root).unwrap();
    let note = load_note(&root.join(relative)).unwrap();
    let document = parse_markdown(&note.body);
    let relative_path = PathBuf::from(relative);
    let context = PageContext {
        document: &document,
        relative_path: Some(&relative_path),
        note: Some(&note),
        notebook_root: Some(&root),
        notebook: Some(&notebook),
    };
    let mut requested = RequestedPreferences::default();
    assert!(requested.set_requested("toc", false));
    assert!(requested.set_requested("page-information", enabled));
    let features = FeatureSet::from_requested(&requested);
    features.page_details(&context)
}

#[test]
fn descriptor_and_capability_are_registered_and_enabled_by_default() {
    let descriptor = descriptor_for("page-information").expect("descriptor");
    assert_eq!(descriptor.label, "Page Information");
    assert!(descriptor.description.contains("page properties"));
    assert!(descriptor.default_enabled);
    assert!(descriptor.availability.is_available());
    assert!(
        registry_descriptors()
            .iter()
            .any(|descriptor| descriptor.id == "page-information")
    );
    assert_eq!(PageInformationCapability.descriptor(), descriptor);
}

#[test]
fn disabled_capability_contributes_nothing_and_enabled_orders_sections() {
    let temp = TempDir::new("page-info-disabled");
    write_note(&temp, "Page.md", "Page", "Body text", None);
    assert_eq!(details_for(&temp, "Page.md", false), Vec::new());

    let details = details_for(&temp, "Page.md", true);
    assert_eq!(details.len(), 1);
    let detail = &details[0];
    assert_eq!(detail.id, "page-information");
    assert_eq!(detail.title, "Page Information");
    assert!(detail.collapsible);
    assert!(detail.expanded);
    let titles: Vec<&str> = detail
        .sections
        .iter()
        .map(|section| section.title.as_deref().unwrap_or(""))
        .collect();
    assert_eq!(
        titles,
        vec!["What Links Here", "See Also", "Related Pages", "Page Facts"]
    );
}

#[test]
fn backlinks_are_distinct_sorted_and_ignore_invalid_sources() {
    let temp = TempDir::new("page-info-backlinks");
    write_note(
        &temp,
        "Index.md",
        "Index",
        "Body\n\n[Open](Target.md)",
        None,
    );
    write_note(
        &temp,
        "Linked.md",
        "Linked",
        "[Open](Target.md) and [Again](Target.md)",
        None,
    );
    write_note(
        &temp,
        "External.md",
        "External",
        "[External](https://example.com) [Broken](Missing.md) [Escape](../Outside.md)",
        None,
    );
    write_note(
        &temp,
        "Code.md",
        "Code",
        "`[Code](Target.md)`\n\n```md\n[Fence](Target.md)\n```\n\n![Image](Target.md)",
        None,
    );
    write_note(&temp, "Target.md", "Target", "[SelfLink](Target.md)", None);
    let info = info_for(&temp, "Target.md");
    assert_eq!(
        info.what_links_here,
        vec![
            PageLink {
                title: "Index".to_owned(),
                relative_path: PathBuf::from("Index.md"),
            },
            PageLink {
                title: "Linked".to_owned(),
                relative_path: PathBuf::from("Linked.md"),
            },
        ]
    );
}

#[test]
fn implicit_directory_links_count_as_backlinks() {
    let temp = TempDir::new("page-info-implicit");
    temp.mkdir("Projects");
    write_note(&temp, "Projects/Child.md", "Child", "Child body", None);
    write_note(
        &temp,
        "Source.md",
        "Source",
        "[Projects](Projects.md)",
        None,
    );
    let root = temp.path().canonicalize().unwrap();
    let notebook = scan_notebook(&root).unwrap();
    let document = parse_markdown("");
    let note = Note::draft("Projects", "", timestamp());
    let relative_path = PathBuf::from("Projects.md");
    let context = PageContext {
        document: &document,
        relative_path: Some(&relative_path),
        note: Some(&note),
        notebook_root: Some(&root),
        notebook: Some(&notebook),
    };
    let info = compute_page_information(&context);
    assert_eq!(
        info.what_links_here,
        vec![PageLink {
            title: "Source".to_owned(),
            relative_path: PathBuf::from("Source.md"),
        }]
    );
}

#[test]
fn see_also_preserves_first_appearance_and_filters_targets() {
    let temp = TempDir::new("page-info-see-also");
    write_note(&temp, "B.md", "Bee", "B body", None);
    write_note(&temp, "A.md", "Alpha", "A body", None);
    write_note(
        &temp,
        "Open.md",
        "Open",
        "[B](B.md)\n\n[A](A.md) and [B again](B.md)\n\n[External](https://example.com) [Broken](Missing.md) [Escape](../x.md)\n\n`[Code](A.md)`\n\n![Image](B.md)",
        None,
    );
    let info = info_for(&temp, "Open.md");
    assert_eq!(
        info.see_also,
        vec![
            PageLink {
                title: "Bee".to_owned(),
                relative_path: PathBuf::from("B.md"),
            },
            PageLink {
                title: "Alpha".to_owned(),
                relative_path: PathBuf::from("A.md"),
            },
        ]
    );
}

#[test]
fn related_pages_order_by_shared_count_then_title_and_ignore_bad_tags() {
    let temp = TempDir::new("page-info-related");
    write_note(&temp, "Open.md", "Open", "Body", Some(&["alpha", "beta"]));
    write_note(
        &temp,
        "Two.md",
        "Two",
        "Body",
        Some(&["alpha", "beta", "gamma"]),
    );
    write_note(&temp, "OneB.md", "Beta", "Body", Some(&["alpha"]));
    write_note(&temp, "OneA.md", "Alpha", "Body", Some(&["alpha"]));
    write_note(&temp, "None.md", "None", "Body", Some(&["delta"]));
    write_note(&temp, "Absent.md", "Absent", "Body", None);
    temp.write(
        "ScalarTags.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Scalar\ntags: not-a-list\n---\n\nBody\n",
    );
    let info = info_for(&temp, "Open.md");
    let titles: Vec<&str> = info
        .related_pages
        .iter()
        .map(|page| page.title.as_str())
        .collect();
    assert_eq!(titles, vec!["Two", "Alpha", "Beta"]);
}

#[test]
fn page_facts_report_title_path_tags_timestamps_headings_and_words() {
    let temp = TempDir::new("page-info-facts");
    write_note(
        &temp,
        "Nested/Page.md",
        "Fancy Page",
        "# Heading\n\nOne two three\n\n## Second",
        Some(&["ideas", "notes"]),
    );
    let info = info_for(&temp, "Nested/Page.md");
    let facts: Vec<(&str, &str)> = info
        .page_facts
        .iter()
        .map(|fact| (fact.label.as_str(), fact.value.as_str()))
        .collect();
    assert_eq!(facts[0], ("Title", "Fancy Page"));
    assert_eq!(facts[1], ("Path", "Nested/Page.md"));
    assert_eq!(facts[2], ("Tags", "ideas, notes"));
    assert!(facts[3].0 == "Created" && !facts[3].1.is_empty());
    assert!(facts[4].0 == "Updated" && !facts[4].1.is_empty());
    assert_ne!(facts[3].1, "2026-12-15T10:00:00+00:00");
    assert_ne!(facts[4].1, "2026-12-15T10:00:00+00:00");
    assert_eq!(facts[5], ("Headings", "2"));
    assert_eq!(facts[6], ("Words", "7"));
}

#[test]
fn plain_and_malformed_markdown_are_skipped_as_non_notes() {
    let temp = TempDir::new("page-info-plain-malformed");
    temp.write("Plain.md", "# Plain heading\n\nSome words here\n");
    temp.write(
        "Malformed.md",
        "---\nmime: application/x-cartapacio-note\ntitle: [broken\n---\n\nBody\n\n[Open](Open.md)\n",
    );
    write_note(&temp, "Open.md", "Open", "See [Plain](Plain.md)", None);
    let info = info_for(&temp, "Open.md");
    let facts: Vec<(&str, &str)> = info
        .page_facts
        .iter()
        .map(|fact| (fact.label.as_str(), fact.value.as_str()))
        .collect();
    assert_eq!(facts[0], ("Title", "Open"));
    assert_eq!(info.what_links_here, Vec::new());
    assert_eq!(info.see_also, Vec::new());
    assert_eq!(info.related_pages, Vec::new());
    let details = details_for(&temp, "Open.md", true);
    assert_eq!(details.len(), 1);
    assert_eq!(details[0].sections[0].entries, Vec::new());
    assert_eq!(details[0].sections[1].entries, Vec::new());
}

#[test]
fn pending_page_facts_show_title_path_and_empty_optional_values() {
    let temp = TempDir::new("page-info-pending");
    write_note(&temp, "Projects/Plan.md", "Plan", "Plan body", None);
    let root = temp.path().canonicalize().unwrap();
    let notebook = scan_notebook(&root).unwrap();
    let document = parse_markdown("");
    let note = Note::draft("Projects", "", timestamp());
    let relative_path = PathBuf::from("Projects.md");
    let context = PageContext {
        document: &document,
        relative_path: Some(&relative_path),
        note: Some(&note),
        notebook_root: Some(&root),
        notebook: Some(&notebook),
    };
    assert!(!root.join("Projects.md").exists());
    let info = compute_page_information(&context);
    let facts: Vec<(&str, &str)> = info
        .page_facts
        .iter()
        .map(|fact| (fact.label.as_str(), fact.value.as_str()))
        .collect();
    assert_eq!(facts[0], ("Title", "Projects"));
    assert_eq!(facts[1], ("Path", "Projects.md"));
    assert_eq!(facts[2], ("Tags", "None"));
    assert_eq!(facts[3], ("Created", "None"));
    assert_eq!(facts[4], ("Updated", "None"));
    assert_eq!(facts[5], ("Headings", "0"));
    assert_eq!(facts[6], ("Words", "0"));
    assert!(!root.join("Projects.md").exists());
}

#[test]
fn non_note_markdown_links_do_not_count_as_see_also_or_backlinks() {
    let temp = TempDir::new("page-info-non-note-links");
    temp.write("Asset.md", "# Plain markdown asset\n");
    write_note(&temp, "Source.md", "Source", "[Asset](Asset.md)", None);
    let source = info_for(&temp, "Source.md");
    assert_eq!(source.see_also, Vec::new());
    assert_eq!(source.what_links_here, Vec::new());
}

#[test]
fn scan_failure_degrades_to_page_facts_only() {
    let document = parse_markdown("# Heading\n\nBody text here");
    let note = Note::new("Open", "# Heading\n\nBody text here", timestamp());
    let relative_path = PathBuf::from("Open.md");
    let missing_root = std::env::temp_dir().join("cartapacio-missing-notebook-root");
    let context = PageContext {
        document: &document,
        relative_path: Some(&relative_path),
        note: Some(&note),
        notebook_root: Some(&missing_root),
        notebook: None,
    };
    let details = PageInformationCapability.page_details(&context);
    assert_eq!(details.len(), 1);
    let sections = &details[0].sections;
    assert_eq!(sections[0].entries, Vec::new());
    assert_eq!(sections[1].entries, Vec::new());
    assert_eq!(sections[2].entries, Vec::new());
    assert_eq!(
        sections[0].empty_text.as_deref(),
        Some("No pages link here yet")
    );
    assert_ne!(sections[3].entries, Vec::new());
    assert_eq!(sections[3].entries[0].detail.as_deref(), Some("Open"));
}

#[test]
fn recomputing_after_editing_backlink_reflects_current_link() {
    let temp = TempDir::new("page-info-refresh-backlink");
    write_note(&temp, "Target.md", "Target", "Target body", None);
    temp.write(
        "Source.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Source\n---\nNo link yet\n",
    );
    assert_eq!(info_for(&temp, "Target.md").what_links_here, Vec::new());

    temp.write(
        "Source.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Source\n---\nSee [Target](Target.md)\n",
    );
    assert_eq!(
        info_for(&temp, "Target.md").what_links_here,
        vec![PageLink {
            title: "Source".to_owned(),
            relative_path: PathBuf::from("Source.md"),
        }]
    );

    temp.write(
        "Source.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Source\n---\nLink removed\n",
    );
    assert_eq!(info_for(&temp, "Target.md").what_links_here, Vec::new());
}

#[test]
fn recomputing_after_tag_edit_updates_related_pages_and_facts() {
    let temp = TempDir::new("page-info-refresh-tags");
    write_note(&temp, "Open.md", "Open", "Body", Some(&["alpha"]));
    write_note(&temp, "Other.md", "Other", "Body", Some(&["beta"]));
    let before = info_for(&temp, "Open.md");
    assert_eq!(before.related_pages, Vec::new());
    assert_eq!(before.page_facts[2].value, "alpha");

    let path = temp.path().join("Open.md");
    let mut note = load_note(&path).unwrap();
    assert!(note.set_tags(&["beta".to_owned()]));
    save_note(&path, &mut note, timestamp()).unwrap();
    let after = info_for(&temp, "Open.md");
    assert_eq!(
        after.related_pages,
        vec![PageLink {
            title: "Other".to_owned(),
            relative_path: PathBuf::from("Other.md"),
        }]
    );
    assert_eq!(after.page_facts[2].value, "beta");
}

#[test]
fn renaming_page_updates_backlinks_see_also_titles_and_facts() {
    let temp = TempDir::new("page-info-refresh-rename");
    write_note(&temp, "Target.md", "Target", "Target body", None);
    write_note(&temp, "Open.md", "Open", "See [Target](Target.md)", None);
    assert_eq!(info_for(&temp, "Open.md").see_also[0].title, "Target");

    rename_page(
        temp.path(),
        Path::new("Target"),
        "Renamed Page",
        timestamp(),
    )
    .unwrap();
    assert_eq!(
        info_for(&temp, "Open.md").see_also,
        vec![PageLink {
            title: "Renamed Page".to_owned(),
            relative_path: PathBuf::from("renamed-page.md"),
        }]
    );
    let renamed = info_for(&temp, "renamed-page.md");
    assert_eq!(
        renamed.what_links_here,
        vec![PageLink {
            title: "Open".to_owned(),
            relative_path: PathBuf::from("Open.md"),
        }]
    );
    assert_eq!(renamed.page_facts[0].value, "Renamed Page");
    assert_eq!(renamed.page_facts[1].value, "renamed-page.md");
}

#[test]
fn unreadable_notes_are_skipped_without_breaking_target_details() {
    let temp = TempDir::new("page-info-unreadable");
    write_note(&temp, "Target.md", "Target", "Target body", None);
    write_note(
        &temp,
        "Unreadable.md",
        "Unreadable",
        "See [Target](Target.md)\n",
        None,
    );
    let unreadable = temp.path().join("Unreadable.md");
    fs::set_permissions(&unreadable, fs::Permissions::from_mode(0o000)).unwrap();
    let details = details_for(&temp, "Target.md", true);
    fs::set_permissions(&unreadable, fs::Permissions::from_mode(0o644)).unwrap();
    assert_eq!(details.len(), 1);
    assert_eq!(details[0].sections.len(), 4);
    assert_eq!(details[0].sections[0].entries, Vec::new());
    assert_eq!(
        details[0].sections[0].empty_text.as_deref(),
        Some("No pages link here yet")
    );
    assert_ne!(details[0].sections[3].entries, Vec::new());
}

#[test]
fn page_detail_entries_carry_navigation_actions_and_no_files_change() {
    let temp = TempDir::new("page-info-actions");
    write_note(&temp, "Target.md", "Target", "Target body", None);
    write_note(
        &temp,
        "Open.md",
        "Open",
        "[Target](Target.md)",
        Some(&["tag"]),
    );
    write_note(
        &temp,
        "Other.md",
        "Other",
        "[Open](Open.md)",
        Some(&["tag"]),
    );
    temp.write("note-only.txt", "not a note");
    let before: Vec<(PathBuf, Vec<u8>)> = walk_files(temp.path())
        .into_iter()
        .map(|path| (path.clone(), fs::read(&path).unwrap()))
        .collect();
    let details = details_for(&temp, "Open.md", true);
    assert_eq!(details.len(), 1);
    let sections = &details[0].sections;
    assert!(matches!(
        sections[0].entries[0].action,
        PageDetailAction::OpenPage { .. }
    ));
    assert!(matches!(
        sections[1].entries[0].action,
        PageDetailAction::OpenPage { .. }
    ));
    assert!(matches!(
        sections[2].entries[0].action,
        PageDetailAction::OpenPage { .. }
    ));
    assert_eq!(sections[3].entries[0].action, PageDetailAction::None);
    assert_eq!(sections[3].entries[0].detail.as_deref(), Some("Open"));
    let after: Vec<(PathBuf, Vec<u8>)> = walk_files(temp.path())
        .into_iter()
        .map(|path| (path.clone(), fs::read(&path).unwrap()))
        .collect();
    assert_eq!(before, after);
}

fn walk_files(root: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                stack.push(path);
            } else {
                files.push(path);
            }
        }
    }
    files.sort();
    files
}
