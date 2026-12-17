use super::{
    BrokenLinkReason, LinkAction, LinkError, LinkPresentation, LinkResolution, LinkRewriteError,
    LinkTarget, NavigationHistory, classify_link, relative_link_path, resolve_link,
    rewrite_asset_links, rewrite_asset_links_with_ignored, rewrite_links,
    rewrite_links_with_ignored,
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
    external.write("real/plan.md", "outside");
    symlink(external.path().join("real"), temp.path().join("linked")).unwrap();
    assert_eq!(
        resolve_link(root, Path::new("a.md"), "linked/plan.md"),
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
        Ok(LinkTarget::Internal {
            relative_path: PathBuf::from("notes/missing.md"),
        })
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
    assert_eq!(
        resolve_link(root, Path::new("a.md"), "notes.txt"),
        Err(LinkError::Missing)
    );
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
fn classifier_distinguishes_pages_pending_drafts_assets_and_external_links() {
    let temp = TempDir::new("links-classifier");
    write_note(&temp, "Page.md", "Body");
    write_note(&temp, "Projects/Plan.md", "Plan");
    temp.write("asset.pdf", "pdf");
    temp.write("plain.md", "# plain markdown asset");

    let page = classify_link(temp.path(), Path::new("Home.md"), "Page.md", &[]);
    assert_eq!(page.presentation, LinkPresentation::Available);
    assert_eq!(
        page.action,
        LinkAction::OpenPage {
            relative_path: PathBuf::from("Page.md"),
        }
    );
    assert!(page.is_available());

    let pending = classify_link(temp.path(), Path::new("Home.md"), "Projects.md", &[]);
    assert_eq!(
        pending.presentation,
        LinkPresentation::Broken(BrokenLinkReason::PendingPage)
    );
    assert_eq!(
        pending.action,
        LinkAction::OpenPendingPage {
            content_path: PathBuf::from("Projects.md"),
        }
    );

    let missing = classify_link(temp.path(), Path::new("Home.md"), "New Idea.md", &[]);
    assert_eq!(
        missing.presentation,
        LinkPresentation::Broken(BrokenLinkReason::MissingPage)
    );
    assert_eq!(
        missing.action,
        LinkAction::OpenMissingPage {
            content_path: PathBuf::from("New Idea.md"),
        }
    );

    for asset in ["asset.pdf", "plain.md"] {
        let resolved = classify_link(temp.path(), Path::new("Home.md"), asset, &[]);
        assert_eq!(resolved.presentation, LinkPresentation::Available);
        assert_eq!(
            resolved.action,
            LinkAction::OpenAsset {
                relative_path: PathBuf::from(asset),
            }
        );
    }

    let external = classify_link(
        temp.path(),
        Path::new("Home.md"),
        "https://example.com",
        &[],
    );
    assert_eq!(external.presentation, LinkPresentation::Available);
    assert_eq!(
        external.action,
        LinkAction::OpenExternal("https://example.com".to_owned())
    );
}

#[test]
fn classifier_marks_ignored_escaping_symlinked_missing_and_unsupported_links_broken() {
    let temp = TempDir::new("links-classifier-broken");
    temp.write("Archive/hidden.pdf", "hidden");
    let external = TempDir::new("links-classifier-external");
    external.write("outside.pdf", "outside");
    symlink(
        external.path().join("outside.pdf"),
        temp.path().join("linked.pdf"),
    )
    .unwrap();

    let ignored = classify_link(
        temp.path(),
        Path::new("Home.md"),
        "Archive/hidden.pdf",
        &[PathBuf::from("Archive")],
    );
    assert_eq!(
        ignored.presentation,
        LinkPresentation::Broken(BrokenLinkReason::Ignored)
    );
    assert_eq!(ignored.action, LinkAction::ShowError);
    assert_eq!(ignored.broken_reason(), Some(BrokenLinkReason::Ignored));

    for destination in ["../outside.pdf", "/tmp/absolute.pdf"] {
        let escaping = classify_link(temp.path(), Path::new("Home.md"), destination, &[]);
        assert_eq!(
            escaping.presentation,
            LinkPresentation::Broken(BrokenLinkReason::Escaping),
            "{destination}"
        );
        assert_eq!(escaping.action, LinkAction::ShowError);
    }

    let missing_asset = classify_link(temp.path(), Path::new("Home.md"), "missing.png", &[]);
    assert_eq!(
        missing_asset.presentation,
        LinkPresentation::Broken(BrokenLinkReason::MissingAsset)
    );
    assert_eq!(missing_asset.action, LinkAction::ShowError);

    let symlinked = classify_link(temp.path(), Path::new("Home.md"), "linked.pdf", &[]);
    assert_eq!(
        symlinked.presentation,
        LinkPresentation::Broken(BrokenLinkReason::Symlink)
    );
    assert_eq!(symlinked.action, LinkAction::ShowError);

    for destination in ["ftp://example.com/x", "#anchor", ""] {
        let unsupported = classify_link(temp.path(), Path::new("Home.md"), destination, &[]);
        assert_eq!(
            unsupported.presentation,
            LinkPresentation::Broken(BrokenLinkReason::Unsupported)
        );
        assert_eq!(unsupported.action, LinkAction::ShowError);
    }

    let resolution = LinkResolution {
        presentation: LinkPresentation::Broken(BrokenLinkReason::MissingAsset),
        action: LinkAction::ShowError,
    };
    assert!(!resolution.is_available());
    assert_eq!(
        resolution.broken_reason(),
        Some(BrokenLinkReason::MissingAsset)
    );
    assert_eq!(
        BrokenLinkReason::MissingAsset.message(),
        "Link target not found"
    );
}

fn write_note(temp: &TempDir, relative: &str, body: &str) {
    temp.write(
        relative,
        &format!("---\nmime: application/x-cartapacio-note\ntitle: Note\n---\n{body}"),
    );
}

#[test]
fn rewrite_updates_only_matching_link_destinations_and_preserves_body_bytes() {
    let temp = TempDir::new("links-rewrite");
    write_note(&temp, "b.md", "target");
    let source_body = "Before [B](b.md \"Note B\") middle [Ext](https://example.com) [B2](<./b.md>) [Missing](missing.md) SomePageName after\n\n```md\n[B](b.md)\n```\n";
    temp.write(
        "a.md",
        &format!(
            "---\nmime: application/x-cartapacio-note\ntitle: A\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\n---\n{source_body}"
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
    write_note(&temp, "b.md", "target");
    write_note(
        &temp,
        "notes/c.md",
        "See [B](../b.md \"B\") and [Other](d.md)\n",
    );
    write_note(&temp, "notes/d.md", "other");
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
    write_note(&temp, "old.md", "[Self](old.md)");
    write_note(&temp, "new.md", "[Self](new.md)");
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
    write_note(&temp, "b.md", "target");
    write_note(&temp, "ok.md", "[B](b.md)");
    write_note(&temp, "locked/ref.md", "[B](../b.md)");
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
    write_note(&temp, "work.md", "root");
    write_note(&temp, "work/plan.md", "plan");
    write_note(
        &temp,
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
    write_note(
        &temp,
        "work/plan.md",
        "See [Root](../projects.md) and [Self](plan.md)\n",
    );
    write_note(
        &temp,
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

#[test]
fn page_rename_rewrites_asset_links_in_moved_page_body() {
    let temp = TempDir::new("links-rewrite-page-assets");
    write_note(
        &temp,
        "work.md",
        "![Diagram](Projects/diagram.svg) and [Other](other.md)\n",
    );
    temp.write("work/diagram.svg", "<svg/>");
    write_note(&temp, "other.md", "Other");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_links(temp.path(), Path::new("Projects"), Path::new("work"), now);
    assert_eq!(errors, Vec::new());
    let rewritten = load_note(&temp.path().join("work.md")).unwrap();
    assert_eq!(
        rewritten.body,
        "![Diagram](work/diagram.svg) and [Other](other.md)\n"
    );
    assert_eq!(rewritten.updated, now);
}

#[test]
fn page_move_rewrites_nested_asset_links_and_moved_descendant_body() {
    let temp = TempDir::new("links-rewrite-move-assets");
    write_note(
        &temp,
        "home.md",
        "![Logo](Projects/logo.png) and [Flow](Projects/diagrams/flow.svg)\n",
    );
    write_note(
        &temp,
        "archive/Projects/Plan.md",
        "[Diagram](../Projects/logo.png) and [Budget](Plan/budget.csv)\n",
    );
    temp.write("archive/Projects/logo.png", "png");
    temp.write("archive/Projects/diagrams/flow.svg", "<svg/>");
    temp.write("archive/Projects/Plan/budget.csv", "csv");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_links(
        temp.path(),
        Path::new("Projects"),
        Path::new("archive/Projects"),
        now,
    );
    assert_eq!(errors, Vec::new());
    let home = load_note(&temp.path().join("home.md")).unwrap();
    assert_eq!(
        home.body,
        "![Logo](archive/Projects/logo.png) and [Flow](archive/Projects/diagrams/flow.svg)\n"
    );
    let plan = load_note(&temp.path().join("archive/Projects/Plan.md")).unwrap();
    assert_eq!(
        plan.body,
        "[Diagram](logo.png) and [Budget](Plan/budget.csv)\n"
    );
}

#[test]
fn asset_rename_rewrites_images_and_links_and_leaves_unrelated_destinations() {
    let temp = TempDir::new("links-rewrite-asset-rename");
    write_note(
        &temp,
        "X.md",
        "![Diagram](X/diagrams/flow.svg) and [Same](./X/diagrams/flow.svg) and [Other](X/other.svg) and [Missing](X/missing.svg) and [Web](https://example.com/X/diagrams/flow.svg)\n\n```md\n![Diagram](X/diagrams/flow.svg)\n```\n",
    );
    temp.write("X/diagrams/flow.svg", "<svg/>");
    temp.write("X/diagrams/flow-2.svg", "<svg/>");
    temp.write("X/other.svg", "<svg/>");
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_asset_links(
        temp.path(),
        Path::new("X/diagrams/flow.svg"),
        Path::new("X/diagrams/flow-2.svg"),
        now,
    );
    assert_eq!(errors, Vec::new());
    let rewritten = load_note(&temp.path().join("X.md")).unwrap();
    assert_eq!(
        rewritten.body,
        "![Diagram](X/diagrams/flow-2.svg) and [Same](X/diagrams/flow-2.svg) and [Other](X/other.svg) and [Missing](X/missing.svg) and [Web](https://example.com/X/diagrams/flow.svg)\n\n```md\n![Diagram](X/diagrams/flow.svg)\n```\n"
    );
    assert_eq!(rewritten.updated, now);
}

#[test]
fn asset_rename_reports_failing_note_and_leaves_it_unchanged() {
    let temp = TempDir::new("links-rewrite-asset-fail");
    temp.write("X/old.svg", "<svg/>");
    write_note(&temp, "ok.md", "[Old](X/old.svg)\n");
    write_note(&temp, "locked/ref.md", "[Old](../X/old.svg)\n");
    let locked = temp.path().join("locked");
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
    let before = fs::read(temp.path().join("locked/ref.md")).unwrap();
    let errors = rewrite_asset_links(
        temp.path(),
        Path::new("X/old.svg"),
        Path::new("X/new.svg"),
        timestamp("2026-12-14T12:00:00+00:00"),
    );
    fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
    assert_eq!(errors.len(), 1);
    assert_eq!(errors[0].note_path, PathBuf::from("locked/ref.md"));
    assert_eq!(fs::read(temp.path().join("locked/ref.md")).unwrap(), before);
    assert_eq!(
        load_note(&temp.path().join("ok.md")).unwrap().body,
        "[Old](X/new.svg)\n"
    );
}

#[test]
fn rewrite_with_ignored_leaves_ignored_notes_untouched() {
    let temp = TempDir::new("links-rewrite-ignored");
    write_note(&temp, "work.md", "Root");
    write_note(&temp, "home.md", "[Work](work.md)");
    write_note(&temp, "Archive/ref.md", "[Work](../work.md)");
    let ignored = [PathBuf::from("Archive")];
    let before_page = fs::read(temp.path().join("Archive/ref.md")).unwrap();
    let now = timestamp("2026-12-14T12:00:00+00:00");
    let errors = rewrite_links_with_ignored(
        temp.path(),
        Path::new("work"),
        Path::new("renamed"),
        now,
        &ignored,
    );
    assert_eq!(errors, Vec::new());
    assert_eq!(
        load_note(&temp.path().join("home.md")).unwrap().body,
        "[Work](renamed.md)"
    );
    assert_eq!(
        fs::read(temp.path().join("Archive/ref.md")).unwrap(),
        before_page
    );

    temp.write("X/old.svg", "<svg/>");
    write_note(&temp, "X.md", "[Old](X/old.svg)");
    write_note(&temp, "Archive/asset.md", "[Old](../X/old.svg)");
    let before_asset = fs::read(temp.path().join("Archive/asset.md")).unwrap();
    let errors = rewrite_asset_links_with_ignored(
        temp.path(),
        Path::new("X/old.svg"),
        Path::new("X/new.svg"),
        now,
        &ignored,
    );
    assert_eq!(errors, Vec::new());
    assert_eq!(
        load_note(&temp.path().join("X.md")).unwrap().body,
        "[Old](X/new.svg)"
    );
    assert_eq!(
        fs::read(temp.path().join("Archive/asset.md")).unwrap(),
        before_asset
    );
}
