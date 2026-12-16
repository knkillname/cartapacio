use super::{
    LinkError, LinkRewriteError, LinkTarget, NavigationHistory, relative_link_path, resolve_link,
    rewrite_links,
};
use crate::document::note::load_note;
use crate::test_support::TempDir;
use chrono::{DateTime, FixedOffset};
use std::fs;
use std::os::unix::fs::{PermissionsExt, symlink};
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
fn implicit_directory_pages_resolve_but_symlinked_targets_do_not() {
    let temp = TempDir::new("links-implicit");
    temp.mkdir("projects");
    temp.mkdir("projects/plan");
    temp.write("a.md", "x");
    let root = temp.path();
    assert_eq!(
        resolve_link(root, Path::new("a.md"), "projects.md"),
        Ok(LinkTarget::Internal {
            relative_path: PathBuf::from("projects.md"),
        })
    );
    assert_eq!(
        resolve_link(root, Path::new("a.md"), "projects/plan.md"),
        Ok(LinkTarget::Internal {
            relative_path: PathBuf::from("projects/plan.md"),
        })
    );
    let external = TempDir::new("links-implicit-external");
    external.mkdir("real");
    symlink(external.path().join("real"), temp.path().join("linked")).unwrap();
    assert_eq!(
        resolve_link(root, Path::new("a.md"), "linked.md"),
        Err(LinkError::Missing)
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
fn history_remaps_entries_in_moved_page_subtrees() {
    let mut history = NavigationHistory::default();
    history.push(PathBuf::from("projects.md"));
    history.push(PathBuf::from("projects/plan.md"));
    history.push(PathBuf::from("other.md"));
    history.remap_for_page_move(Path::new("projects"), Path::new("work"));
    assert_eq!(history.back(), Some(PathBuf::from("work/plan.md")));
    assert_eq!(history.back(), Some(PathBuf::from("work.md")));
    assert_eq!(history.forward(), Some(PathBuf::from("work/plan.md")));
    assert_eq!(history.forward(), Some(PathBuf::from("other.md")));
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
    let errors = rewrite_links(temp.path(), Path::new("b"), Path::new("beta"), now);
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
        Path::new("b"),
        Path::new("archive/b"),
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
        Path::new("old"),
        Path::new("new"),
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
        Path::new("b"),
        Path::new("beta"),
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
fn rewrite_maps_descendant_and_implicit_page_destinations() {
    let temp = TempDir::new("links-rewrite-subtree");
    temp.write("work.md", "root");
    temp.write("work/plan.md", "plan");
    temp.write(
        "a.md",
        "See [Work](work.md), [Plan](work/plan.md), [Old](missing.md)\n",
    );
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_links(
        temp.path(),
        Path::new("work"),
        Path::new("archive/work"),
        now,
    );
    assert_eq!(errors, Vec::new());
    let a = load_note(&temp.path().join("a.md")).unwrap();
    assert_eq!(
        a.body,
        "See [Work](archive/work.md), [Plan](archive/work/plan.md), [Old](missing.md)\n"
    );
    assert_eq!(a.updated, now);
}

#[test]
fn rewrite_maps_implicit_parent_page_and_updates_descendant_ancestor_links() {
    let temp = TempDir::new("links-rewrite-implicit");
    temp.mkdir("work");
    temp.write(
        "work/plan.md",
        "See [Root](../projects.md) and [Self](plan.md)\n",
    );
    temp.write(
        "a.md",
        "See [Projects](projects.md) and [Plan](projects/plan.md)\n",
    );
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_links(temp.path(), Path::new("projects"), Path::new("work"), now);
    assert_eq!(errors, Vec::new());
    let a = load_note(&temp.path().join("a.md")).unwrap();
    assert_eq!(a.body, "See [Projects](work.md) and [Plan](work/plan.md)\n");
    let moved_plan = load_note(&temp.path().join("work/plan.md")).unwrap();
    assert_eq!(
        moved_plan.body,
        "See [Root](../work.md) and [Self](plan.md)\n"
    );
}

#[test]
fn link_rewrite_error_is_comparable() {
    let error = LinkRewriteError {
        note_path: PathBuf::from("a.md"),
        message: "failed".to_owned(),
    };
    assert_eq!(error.note_path, PathBuf::from("a.md"));
}
