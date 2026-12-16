//! Optional page information capability.
//!
//! Computes backlinks, outgoing links, tag-related pages, and read-only page
//! facts in memory from the current notebook snapshot. The capability never
//! writes notebook files or metadata and contributes one collapsible detail
//! rendered in the Properties dialog by generic front-end widgets.

use std::cmp::Ordering;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use crate::capabilities::{
    Capability, CapabilityDescriptor, PageContext, PageDetail, PageDetailAction, PageDetailEntry,
    PageDetailSection,
};
use crate::links::{LinkTarget, resolve_link};
use crate::markdown::{Block, Document, Inline, collect_headings, parse_markdown};
use crate::note::{Note, load_note};
use crate::notebook::{Notebook, page_base_from_content, page_display_title, scan_notebook};

/// Capability contributing the collapsible Page Information detail.
#[derive(Debug, Clone, Copy, Default)]
pub struct PageInformationCapability;

/// One related or navigable page entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageLink {
    /// Display title of the linked or linking page.
    pub title: String,
    /// Notebook-relative content path used for navigation.
    pub relative_path: PathBuf,
}

/// One read-only page fact row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageFact {
    /// Fact label shown in the panel.
    pub label: String,
    /// Fact value shown in the panel.
    pub value: String,
}

/// Complete UI-independent page information computed for one open page.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PageInformation {
    /// Distinct pages linking to the open page, sorted by display title.
    pub what_links_here: Vec<PageLink>,
    /// Distinct internal targets linked from the open page in first-appearance order.
    pub see_also: Vec<PageLink>,
    /// Distinct pages sharing at least one tag, ordered by shared count then title.
    pub related_pages: Vec<PageLink>,
    /// Read-only facts about the open page.
    pub page_facts: Vec<PageFact>,
}

impl Capability for PageInformationCapability {
    fn descriptor(&self) -> CapabilityDescriptor {
        CapabilityDescriptor::new(
            "page-information",
            "Page Information",
            "Show backlinks, related pages, and page facts in page properties",
            true,
        )
    }

    fn page_details(&self, context: &PageContext<'_>) -> Vec<PageDetail> {
        if context.note.is_none() {
            return Vec::new();
        }
        vec![page_detail_from_information(&compute_page_information(
            context,
        ))]
    }
}

/// Computes all page-information sections from the current notebook snapshot.
#[must_use]
pub fn compute_page_information(context: &PageContext<'_>) -> PageInformation {
    let note = context.note;
    let root = context.notebook_root;
    let current_rel = context.relative_path;
    let other_pages = load_other_pages(context, root, current_rel);

    let what_links_here = compute_backlinks(root, current_rel, &other_pages, context.notebook);
    let see_also = compute_see_also(context, root, current_rel, &other_pages, context.notebook);
    let related_pages = compute_related_pages(note, current_rel, &other_pages);
    let page_facts = note.map_or_else(Vec::new, |note| compute_page_facts(context, note));
    PageInformation {
        what_links_here,
        see_also,
        related_pages,
        page_facts,
    }
}

/// Loaded metadata and body for one other readable notebook page.
struct LoadedPage {
    relative_path: PathBuf,
    title: String,
    note: Note,
}

/// Loads every readable note in the current notebook snapshot except the open page.
fn load_other_pages(
    context: &PageContext<'_>,
    root: Option<&Path>,
    current_rel: Option<&Path>,
) -> Vec<LoadedPage> {
    let note_paths = notebook_note_paths(context, root);
    let Some(root) = root else {
        return Vec::new();
    };
    let mut loaded = Vec::new();
    for relative_path in note_paths {
        if current_rel.is_some_and(|current| current == relative_path) {
            continue;
        }
        let Ok(note) = load_note(&root.join(&relative_path)) else {
            continue;
        };
        let base = page_base_from_content(&relative_path).unwrap_or_else(|| relative_path.clone());
        let title = page_display_title(&note.title, &base);
        loaded.push(LoadedPage {
            relative_path,
            title,
            note,
        });
    }
    loaded
}

/// Returns note content paths from the active notebook snapshot or a fallback scan.
fn notebook_note_paths(context: &PageContext<'_>, root: Option<&Path>) -> Vec<PathBuf> {
    if let Some(notebook) = context.notebook {
        return notebook.note_paths();
    }
    root.map_or_else(Vec::new, |root| {
        scan_notebook(root).map_or_else(|_| Vec::new(), |notebook| notebook.note_paths())
    })
}

/// Computes distinct backlink pages sorted by display title.
fn compute_backlinks(
    root: Option<&Path>,
    current_rel: Option<&Path>,
    other_pages: &[LoadedPage],
    notebook: Option<&Notebook>,
) -> Vec<PageLink> {
    let (Some(root), Some(current_rel)) = (root, current_rel) else {
        return Vec::new();
    };
    let mut links = Vec::new();
    for page in other_pages {
        let document = parse_markdown(&page.note.body);
        let targets = internal_targets(root, &page.relative_path, &document, notebook);
        if targets.iter().any(|target| target == current_rel) {
            links.push(page_link(page));
        }
    }
    sort_by_title(&mut links);
    links
}

/// Computes distinct outgoing internal targets in first-appearance order.
fn compute_see_also(
    context: &PageContext<'_>,
    root: Option<&Path>,
    current_rel: Option<&Path>,
    other_pages: &[LoadedPage],
    notebook: Option<&Notebook>,
) -> Vec<PageLink> {
    let (Some(root), Some(current_rel)) = (root, current_rel) else {
        return Vec::new();
    };
    let targets = internal_targets(root, current_rel, context.document, notebook);
    let mut seen = BTreeSet::new();
    let mut links = Vec::new();
    for target in targets {
        if !seen.insert(target.clone()) {
            continue;
        }
        let title = target_display_title(root, &target, other_pages);
        links.push(PageLink {
            title,
            relative_path: target,
        });
    }
    links
}

/// Builds a navigable link entry for one loaded page.
fn page_link(page: &LoadedPage) -> PageLink {
    PageLink {
        title: page.title.clone(),
        relative_path: page.relative_path.clone(),
    }
}

/// Computes related pages ordered by shared distinct tag count then title.
fn compute_related_pages(
    note: Option<&Note>,
    current_rel: Option<&Path>,
    other_pages: &[LoadedPage],
) -> Vec<PageLink> {
    let Some(open_tags) = note.and_then(Note::tags) else {
        return Vec::new();
    };
    let open_tags: BTreeSet<String> = open_tags.into_iter().collect();
    if open_tags.is_empty() {
        return Vec::new();
    }
    let mut related: Vec<(PageLink, usize)> = Vec::new();
    for page in other_pages {
        if current_rel.is_some_and(|current| current == page.relative_path) {
            continue;
        }
        let Some(tags) = page.note.tags() else {
            continue;
        };
        let shared = tags
            .into_iter()
            .filter(|tag| open_tags.contains(tag))
            .collect::<BTreeSet<_>>()
            .len();
        if shared == 0 {
            continue;
        }
        related.push((page_link(page), shared));
    }
    related.sort_by(|(left_link, left_shared), (right_link, right_shared)| {
        right_shared
            .cmp(left_shared)
            .then_with(|| compare_links(left_link, right_link))
    });
    related.into_iter().map(|(link, _)| link).collect()
}

/// Computes read-only page facts for the open page.
fn compute_page_facts(context: &PageContext<'_>, note: &Note) -> Vec<PageFact> {
    let base = context
        .relative_path
        .and_then(page_base_from_content)
        .or_else(|| context.relative_path.map(Path::to_path_buf))
        .unwrap_or_default();
    let title = page_display_title(&note.title, &base);
    let path = context
        .relative_path
        .map_or_else(String::new, |path| path.display().to_string());
    let tags = match note.tags() {
        Some(tags) if tags.is_empty() => "None".to_owned(),
        Some(tags) => tags.join(", "),
        None => "Unsupported format".to_owned(),
    };
    let heading_count = collect_headings(context.document).len();
    let word_count = note.body.split_whitespace().count();
    vec![
        fact("Title", title),
        fact("Path", path),
        fact("Tags", tags),
        fact("Created", note.created.to_rfc3339()),
        fact("Updated", note.updated.to_rfc3339()),
        fact("Headings", heading_count.to_string()),
        fact("Words", word_count.to_string()),
    ]
}

/// Builds one fact row.
fn fact(label: &str, value: String) -> PageFact {
    PageFact {
        label: label.to_owned(),
        value,
    }
}

/// Resolves inline Markdown link destinations to visible internal notebook targets.
fn internal_targets(
    root: &Path,
    source_rel: &Path,
    document: &Document,
    notebook: Option<&Notebook>,
) -> Vec<PathBuf> {
    let mut destinations = Vec::new();
    collect_block_destinations(&document.blocks, &mut destinations);
    destinations
        .into_iter()
        .filter_map(
            |destination| match resolve_link(root, source_rel, &destination) {
                Ok(LinkTarget::Internal { relative_path }) => {
                    if notebook.is_some_and(|notebook| {
                        page_base_from_content(&relative_path)
                            .is_none_or(|base| notebook.find_page(&base).is_none())
                    }) {
                        None
                    } else {
                        Some(relative_path)
                    }
                }
                Ok(LinkTarget::External(_) | LinkTarget::Unsupported) | Err(_) => None,
            },
        )
        .collect()
}

/// Recursively collects link destinations from blocks, excluding images and code.
fn collect_block_destinations(blocks: &[Block], destinations: &mut Vec<String>) {
    for block in blocks {
        match block {
            Block::Heading { spans, .. } | Block::Paragraph(spans) => {
                collect_inline_destinations(spans, destinations);
            }
            Block::List { items, .. } => {
                for item in items {
                    collect_block_destinations(&item.blocks, destinations);
                }
            }
            Block::BlockQuote(children) => collect_block_destinations(children, destinations),
            Block::CodeBlock { .. } | Block::ThematicBreak | Block::Html(_) => {}
        }
    }
}

/// Recursively collects link destinations from inline spans, excluding image destinations.
fn collect_inline_destinations(inlines: &[Inline], destinations: &mut Vec<String>) {
    for inline in inlines {
        match inline {
            Inline::Link {
                label, destination, ..
            } => {
                destinations.push(destination.clone());
                collect_inline_destinations(label, destinations);
            }
            Inline::Emphasis(children) | Inline::Strong(children) => {
                collect_inline_destinations(children, destinations);
            }
            Inline::Text(_)
            | Inline::Code(_)
            | Inline::Image { .. }
            | Inline::TaskMarker(_)
            | Inline::Math { .. }
            | Inline::SoftBreak
            | Inline::HardBreak
            | Inline::Html(_) => {}
        }
    }
}

/// Resolves the display title of a linked page, falling back to its base name.
fn target_display_title(root: &Path, relative_path: &Path, other_pages: &[LoadedPage]) -> String {
    if let Some(page) = other_pages
        .iter()
        .find(|page| page.relative_path == relative_path)
    {
        return page.title.clone();
    }
    let base = page_base_from_content(relative_path).unwrap_or_else(|| relative_path.to_path_buf());
    let title =
        load_note(&root.join(relative_path)).map_or_else(|_| String::new(), |note| note.title);
    page_display_title(&title, &base)
}

/// Sorts page links by case-insensitive display title then relative path.
fn sort_by_title(links: &mut [PageLink]) {
    links.sort_by(compare_links);
}

/// Compares page links by case-insensitive display title then relative path.
fn compare_links(left: &PageLink, right: &PageLink) -> Ordering {
    left.title
        .to_lowercase()
        .cmp(&right.title.to_lowercase())
        .then_with(|| left.relative_path.cmp(&right.relative_path))
}

/// Converts computed page information into the generic page-detail contract.
fn page_detail_from_information(info: &PageInformation) -> PageDetail {
    let link_section = |title: &str, links: &[PageLink], empty: &str| PageDetailSection {
        title: Some(title.to_owned()),
        entries: links
            .iter()
            .map(|link| PageDetailEntry {
                label: link.title.clone(),
                detail: None,
                level: 0,
                action: PageDetailAction::OpenPage {
                    relative_path: link.relative_path.clone(),
                },
            })
            .collect(),
        empty_text: Some(empty.to_owned()),
    };
    PageDetail {
        id: "page-information".to_owned(),
        title: "Page Information".to_owned(),
        collapsible: true,
        expanded: true,
        sections: vec![
            link_section(
                "What Links Here",
                &info.what_links_here,
                "No pages link here yet",
            ),
            link_section("See Also", &info.see_also, "No outgoing links yet"),
            link_section("Related Pages", &info.related_pages, "No related pages yet"),
            PageDetailSection {
                title: Some("Page Facts".to_owned()),
                entries: info
                    .page_facts
                    .iter()
                    .map(|fact| PageDetailEntry {
                        label: fact.label.clone(),
                        detail: Some(fact.value.clone()),
                        level: 0,
                        action: PageDetailAction::None,
                    })
                    .collect(),
                empty_text: None,
            },
        ],
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::{Path, PathBuf};

    use chrono::DateTime;

    use super::{PageInformation, PageInformationCapability, PageLink, compute_page_information};
    use crate::capabilities::{
        Capability, FeatureSet, PageContext, PageDetailAction, RequestedPreferences,
        descriptor_for, registry_descriptors,
    };
    use crate::markdown::parse_markdown;
    use crate::note::{Note, load_note, save_new_note_file, save_note};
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
            "---\ntitle: Scalar\ntags: not-a-list\n---\n\nBody\n",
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
        assert!(facts[3].0 == "Created" && facts[3].1.contains("2026-12-15"));
        assert!(facts[4].0 == "Updated" && facts[4].1.contains("2026-12-15"));
        assert_eq!(facts[5], ("Headings", "2"));
        assert_eq!(facts[6], ("Words", "7"));
    }

    #[test]
    fn plain_markdown_and_malformed_notes_are_handled_safely() {
        let temp = TempDir::new("page-info-plain-malformed");
        temp.write("Plain.md", "# Plain heading\n\nSome words here\n");
        temp.write(
            "Malformed.md",
            "---\ntitle: [broken\n---\n\nBody\n\n[Open](Plain.md)\n",
        );
        write_note(&temp, "Open.md", "Open", "See [Plain](Plain.md)", None);
        let info = info_for(&temp, "Plain.md");
        let facts: Vec<(&str, &str)> = info
            .page_facts
            .iter()
            .map(|fact| (fact.label.as_str(), fact.value.as_str()))
            .collect();
        assert_eq!(facts[0], ("Title", "Plain"));
        assert_eq!(facts[2], ("Tags", "None"));
        assert_eq!(facts[5], ("Headings", "1"));
        assert_eq!(facts[6], ("Words", "6"));
        assert_eq!(
            info.what_links_here,
            vec![PageLink {
                title: "Open".to_owned(),
                relative_path: PathBuf::from("Open.md"),
            }]
        );
        let details = details_for(&temp, "Plain.md", true);
        assert_eq!(details.len(), 1);
        assert_eq!(details[0].sections[0].entries.len(), 1);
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
        temp.write("Source.md", "No link yet\n");
        assert_eq!(info_for(&temp, "Target.md").what_links_here, Vec::new());

        temp.write("Source.md", "See [Target](Target.md)\n");
        assert_eq!(
            info_for(&temp, "Target.md").what_links_here,
            vec![PageLink {
                title: "Source".to_owned(),
                relative_path: PathBuf::from("Source.md"),
            }]
        );

        temp.write("Source.md", "Link removed\n");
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
        temp.write("Unreadable.md", "See [Target](Target.md)\n");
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
}
