//! Optional page information capability.
//!
//! Computes backlinks, outgoing links, tag-related pages, and read-only page
//! facts in memory from the current notebook snapshot. The capability never
//! writes notebook files or metadata and contributes one collapsible detail
//! rendered in the Properties dialog by generic front-end widgets.

use std::cmp::Ordering;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use chrono::DateTime;

use crate::capabilities::{
    Capability, CapabilityDescriptor, PageContext, PageDetail, PageDetailAction, PageDetailEntry,
    PageDetailSection,
};
use crate::document::markdown::{Block, Document, Inline, collect_headings, parse_markdown};
use crate::document::note::{Note, load_note};
use crate::i18n::{format_timestamp, t};
use crate::notebook::links::{LinkAction, classify_link};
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
            t("Page Information"),
            t("Show backlinks, related pages, and page facts in page properties"),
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
        Some(tags) if tags.is_empty() => t("None"),
        Some(tags) => tags.join(", "),
        None => t("Unsupported format"),
    };
    let created = formatted_metadata_timestamp(note, "created");
    let updated = formatted_metadata_timestamp(note, "updated");
    let heading_count = collect_headings(context.document).len();
    let word_count = note.body.split_whitespace().count();
    vec![
        fact(&t("Title"), title),
        fact(&t("Path"), path),
        fact(&t("Tags"), tags),
        fact(&t("Created"), created),
        fact(&t("Updated"), updated),
        fact(&t("Headings"), heading_count.to_string()),
        fact(&t("Words"), word_count.to_string()),
    ]
}

/// Formats a managed metadata timestamp for localized display.
fn formatted_metadata_timestamp(note: &Note, key: &str) -> String {
    let Some(value) = note.metadata.get(key).and_then(|value| value.as_str()) else {
        return t("None");
    };
    DateTime::parse_from_rfc3339(value).map_or_else(|_| value.to_owned(), format_timestamp)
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
        .filter_map(|destination| {
            let resolution = classify_link(root, source_rel, &destination, &[]);
            let relative_path = match resolution.action {
                LinkAction::OpenPage { relative_path }
                | LinkAction::OpenPendingPage {
                    content_path: relative_path,
                } => relative_path,
                LinkAction::OpenMissingPage { .. }
                | LinkAction::OpenAsset { .. }
                | LinkAction::OpenExternal(_)
                | LinkAction::ShowError => return None,
            };
            if notebook.is_some_and(|notebook| {
                page_base_from_content(&relative_path)
                    .is_none_or(|base| notebook.find_page(&base).is_none())
            }) {
                None
            } else {
                Some(relative_path)
            }
        })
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
        title: t("Page Information"),
        collapsible: true,
        expanded: true,
        sections: vec![
            link_section(
                &t("What Links Here"),
                &info.what_links_here,
                &t("No pages link here yet"),
            ),
            link_section(&t("See Also"), &info.see_also, &t("No outgoing links yet")),
            link_section(
                &t("Related Pages"),
                &info.related_pages,
                &t("No related pages yet"),
            ),
            PageDetailSection {
                title: Some(t("Page Facts")),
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
mod tests;
