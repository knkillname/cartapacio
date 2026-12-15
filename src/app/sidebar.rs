//! Sidebar page flattening, rendering, and row-to-page mapping.
//!
//! [`rebuild_sidebar`] flattens the unified notebook page tree into
//! `GtkListBox` rows and returns a [`SidebarEntry`] vector parallel to row
//! indexes. Every row is an activatable page entry with consistent page
//! iconography and subpage indentation; the index mapping is the invariant
//! used by activation and context-menu handlers.

use std::path::{Path, PathBuf};

use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::note::load_note;
use cartapacio::notebook::{Notebook, Page, page_content_path};

/// Flattened display row before GTK widgets are created.
#[derive(Debug, Clone, PartialEq, Eq)]
struct SidebarRow {
    /// Initial label before a page's YAML title is loaded.
    label: String,
    /// Notebook-relative base path of the page.
    base_path: PathBuf,
    /// Nesting depth used for left indentation.
    depth: usize,
}

/// Mapping from a sidebar list row index back to its page paths.
///
/// Stored alongside rebuilt rows so callbacks resolve the target after the
/// `GtkListBox` has been repopulated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct SidebarEntry {
    /// Notebook-relative base path of the page.
    pub(super) base_path: PathBuf,
    /// Logical notebook-relative `.md` content path used for active matching.
    pub(super) content_path: PathBuf,
}

/// Returns the page base path for a sidebar row, or `None` for an invalid index.
pub(super) fn page_base_at(entries: &[SidebarEntry], index: usize) -> Option<PathBuf> {
    entries.get(index).map(|entry| entry.base_path.clone())
}

/// Rebuilds all sidebar rows for a notebook and returns the row-index mapping.
///
/// Page rows display the YAML title when a content file is readable, falling
/// back to the directory/file stem. The active page row is selected after
/// rebuilding; clearing and repopulating invalidates old row pointers.
pub(super) fn rebuild_sidebar(
    list: &gtk::ListBox,
    notebook: &Notebook,
    active_content: Option<&Path>,
) -> Vec<SidebarEntry> {
    list.remove_all();
    let mut entries = Vec::new();
    let mut active_row = None;
    for row in flatten_rows(notebook) {
        let content_path = page_content_path(&row.base_path);
        let entry = SidebarEntry {
            base_path: row.base_path.clone(),
            content_path: content_path.clone(),
        };
        let absolute = notebook.root.join(&content_path);
        let title = if absolute.is_file() {
            load_note(&absolute).map_or_else(|_| row.label.clone(), |note| note.title)
        } else {
            row.label.clone()
        };
        let is_active =
            active_content.is_some_and(|active| active == absolute || active == content_path);
        let list_row = build_row(&row, &title, is_active);
        list.append(&list_row);
        if is_active {
            active_row = Some(list_row);
        }
        entries.push(entry);
    }
    if let Some(row) = active_row {
        list.select_row(Some(&row));
    }
    entries
}

/// Flattens the page tree depth-first into display rows.
fn flatten_rows(notebook: &Notebook) -> Vec<SidebarRow> {
    let mut rows = Vec::new();
    for page in &notebook.pages {
        push_page_rows(page, 0, &mut rows);
    }
    rows
}

/// Appends a page and its nested subpages at the given depth.
fn push_page_rows(page: &Page, depth: usize, rows: &mut Vec<SidebarRow>) {
    rows.push(SidebarRow {
        label: page.name.clone(),
        base_path: page.base_path.clone(),
        depth,
    });
    for child in &page.subpages {
        push_page_rows(child, depth + 1, rows);
    }
}

/// Builds one sidebar list row with clamped indentation, page icon, label, and tooltip.
///
/// Every page row is activatable and selectable. The decorative icon is marked
/// presentational so screen readers announce only the row label.
fn build_row(row: &SidebarRow, title: &str, active: bool) -> gtk::ListBoxRow {
    let list_row = gtk::ListBoxRow::new();
    list_row.set_activatable(true);
    list_row.set_selectable(true);

    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
    // Cap indentation so deeply nested pages keep readable label width.
    let depth = i32::try_from(row.depth.min(6)).unwrap_or_default();
    container.set_margin_start(12 + depth * 16);
    container.set_margin_end(12);
    container.set_margin_top(6);
    container.set_margin_bottom(6);

    let icon = gtk::Image::from_icon_name("text-x-generic-symbolic");
    icon.add_css_class("dim-label");
    icon.set_valign(gtk::Align::Center);
    icon.set_accessible_role(gtk::AccessibleRole::Presentation);
    container.append(&icon);

    let label = gtk::Label::builder()
        .label(title)
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    if active {
        label.add_css_class("heading");
    }
    if title.chars().count() > 20 {
        label.set_tooltip_text(Some(title));
    }
    container.append(&label);

    list_row.set_child(Some(&container));
    list_row
}

#[cfg(test)]
mod tests {
    use super::{SidebarEntry, SidebarRow, flatten_rows, page_base_at};
    use cartapacio::notebook::{Notebook, Page};
    use std::path::PathBuf;

    fn page(name: &str, base: &str, has_content_file: bool, subpages: Vec<Page>) -> Page {
        Page {
            name: name.to_owned(),
            base_path: PathBuf::from(base),
            has_content_file,
            subpages,
        }
    }

    fn row(label: &str, base: &str, depth: usize) -> SidebarRow {
        SidebarRow {
            label: label.to_owned(),
            base_path: PathBuf::from(base),
            depth,
        }
    }

    #[test]
    fn flatten_rows_matches_nested_page_hierarchy_order_and_depth() {
        let notebook = Notebook {
            root: PathBuf::from("/tmp/notebook"),
            pages: vec![
                page(
                    "Projects",
                    "Projects",
                    true,
                    vec![
                        page(
                            "2026",
                            "Projects/2026",
                            false,
                            vec![page("Q1", "Projects/2026/Q1", true, Vec::new())],
                        ),
                        page("Plan", "Projects/Plan", true, Vec::new()),
                    ],
                ),
                page("Archive", "Archive", false, Vec::new()),
                page("Root", "Root", true, Vec::new()),
            ],
        };

        assert_eq!(
            flatten_rows(&notebook),
            vec![
                row("Projects", "Projects", 0),
                row("2026", "Projects/2026", 1),
                row("Q1", "Projects/2026/Q1", 2),
                row("Plan", "Projects/Plan", 1),
                row("Archive", "Archive", 0),
                row("Root", "Root", 0),
            ]
        );
    }

    #[test]
    fn flatten_rows_handles_empty_notebook() {
        let notebook = Notebook {
            root: PathBuf::from("/tmp/empty"),
            pages: Vec::new(),
        };
        assert_eq!(flatten_rows(&notebook), Vec::new());
    }

    #[test]
    fn sidebar_entries_map_rows_to_page_bases_and_content_paths() {
        let entries = vec![
            SidebarEntry {
                base_path: PathBuf::from("Projects"),
                content_path: PathBuf::from("Projects.md"),
            },
            SidebarEntry {
                base_path: PathBuf::from("Projects/Plan"),
                content_path: PathBuf::from("Projects/Plan.md"),
            },
        ];

        assert_eq!(page_base_at(&entries, 0), Some(PathBuf::from("Projects")));
        assert_eq!(entries[1].content_path, PathBuf::from("Projects/Plan.md"));
        assert_eq!(page_base_at(&entries, 2), None);
    }
}
