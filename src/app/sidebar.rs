//! Sidebar row flattening, rendering, and row-to-path mapping.
//!
//! [`rebuild_sidebar`] flattens the notebook tree (each section, its nested
//! sections, then its notes, followed by root notes) into `GtkListBox` rows
//! and returns a [`SidebarEntry`] vector parallel to row indexes. That index
//! mapping is the invariant used by activation and context-menu handlers: a
//! row's index always addresses the same entry in `SidebarEntry`.

use std::path::{Path, PathBuf};

use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::note::load_note;
use cartapacio::notebook::{Notebook, Section};

/// Distinguishes folder sections from note rows in the sidebar model.
#[derive(Debug, Clone, PartialEq, Eq)]
enum SidebarRowKind {
    /// Expandable notebook folder row.
    Section,
    /// Selectable Markdown note row.
    Note,
}

/// Flattened display row before GTK widgets are created.
#[derive(Debug, Clone, PartialEq, Eq)]
struct SidebarRow {
    /// Initial label before a note's YAML title is loaded.
    label: String,
    /// Notebook-relative path of the section or note.
    relative_path: PathBuf,
    /// Nesting depth used for left indentation.
    depth: usize,
    /// Whether the row represents a folder or note.
    kind: SidebarRowKind,
}

/// Mapping from a sidebar list row index back to its section or note path.
///
/// Stored alongside rebuilt rows so callbacks can resolve the target after
/// the `GtkListBox` has been repopulated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum SidebarEntry {
    /// Folder section at this relative path.
    Section(PathBuf),
    /// Note at this absolute path inside the notebook root.
    Note(PathBuf),
}

/// Returns the absolute note path for a sidebar row, or `None` for folder rows and invalid indexes.
pub(super) fn note_target_at(entries: &[SidebarEntry], index: usize) -> Option<PathBuf> {
    match entries.get(index)? {
        SidebarEntry::Note(path) => Some(path.clone()),
        SidebarEntry::Section(_) => None,
    }
}

/// Returns the relative section path for a sidebar row, or `None` for note rows and invalid indexes.
pub(super) fn section_target_at(entries: &[SidebarEntry], index: usize) -> Option<PathBuf> {
    match entries.get(index)? {
        SidebarEntry::Section(path) => Some(path.clone()),
        SidebarEntry::Note(_) => None,
    }
}

/// Rebuilds all sidebar rows for a notebook and returns the row-index mapping.
///
/// Note rows display the note's YAML title when readable, falling back to the
/// file stem. The active note row is selected after rebuilding; clearing and
/// repopulating the list invalidates old row pointers and indexes.
pub(super) fn rebuild_sidebar(
    list: &gtk::ListBox,
    notebook: &Notebook,
    active_note: Option<&Path>,
) -> Vec<SidebarEntry> {
    list.remove_all();
    let mut entries = Vec::new();
    let mut active_row = None;
    for row in flatten_rows(notebook) {
        let entry = match row.kind {
            SidebarRowKind::Section => SidebarEntry::Section(row.relative_path.clone()),
            SidebarRowKind::Note => SidebarEntry::Note(notebook.root.join(&row.relative_path)),
        };
        let title = match &entry {
            SidebarEntry::Note(path) => {
                load_note(path).map_or_else(|_| row.label.clone(), |note| note.title)
            }
            SidebarEntry::Section(_) => row.label.clone(),
        };
        let is_active = active_note
            .is_some_and(|active| matches!(&entry, SidebarEntry::Note(path) if path == active));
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

/// Flattens the notebook tree into display rows: sections depth-first, then root notes.
fn flatten_rows(notebook: &Notebook) -> Vec<SidebarRow> {
    let mut rows = Vec::new();
    for section in &notebook.sections {
        push_section_rows(section, 0, &mut rows);
    }
    rows.extend(notebook.notes.iter().map(|note| SidebarRow {
        label: note.name.clone(),
        relative_path: note.relative_path.clone(),
        depth: 0,
        kind: SidebarRowKind::Note,
    }));
    rows
}

/// Appends a section, its nested subsections, and its notes at the given depth.
fn push_section_rows(section: &Section, depth: usize, rows: &mut Vec<SidebarRow>) {
    rows.push(SidebarRow {
        label: section.name.clone(),
        relative_path: section.relative_path.clone(),
        depth,
        kind: SidebarRowKind::Section,
    });
    for child in &section.sections {
        push_section_rows(child, depth + 1, rows);
    }
    rows.extend(section.notes.iter().map(|note| SidebarRow {
        label: note.name.clone(),
        relative_path: note.relative_path.clone(),
        depth: depth + 1,
        kind: SidebarRowKind::Note,
    }));
}

/// Builds one sidebar list row with clamped indentation, icon, label, and long-title tooltip.
///
/// Only note rows are activatable; folder rows remain selectable for
/// section-targeted creation and context actions. The decorative icon is
/// marked as presentational so screen readers announce only the row label.
fn build_row(row: &SidebarRow, title: &str, active: bool) -> gtk::ListBoxRow {
    let list_row = gtk::ListBoxRow::new();
    list_row.set_activatable(row.kind == SidebarRowKind::Note);
    list_row.set_selectable(true);

    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
    // Cap indentation so deeply nested folders keep readable label width.
    let depth = i32::try_from(row.depth.min(6)).unwrap_or_default();
    container.set_margin_start(12 + depth * 16);
    container.set_margin_end(12);
    container.set_margin_top(6);
    container.set_margin_bottom(6);

    let icon_name = match row.kind {
        SidebarRowKind::Section => "folder-symbolic",
        SidebarRowKind::Note => "text-x-generic-symbolic",
    };
    let icon = gtk::Image::from_icon_name(icon_name);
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
    if row.kind == SidebarRowKind::Section || active {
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
    use super::{
        SidebarEntry, SidebarRow, SidebarRowKind, flatten_rows, note_target_at, section_target_at,
    };
    use cartapacio::notebook::{NoteEntry, Notebook, Section};
    use std::path::PathBuf;

    fn note(name: &str, relative: &str) -> NoteEntry {
        NoteEntry {
            name: name.to_owned(),
            relative_path: PathBuf::from(relative),
        }
    }

    fn row(label: &str, relative: &str, depth: usize, kind: SidebarRowKind) -> SidebarRow {
        SidebarRow {
            label: label.to_owned(),
            relative_path: PathBuf::from(relative),
            depth,
            kind,
        }
    }

    #[test]
    fn flatten_rows_matches_nested_hierarchy_order_and_depth() {
        let notebook = Notebook {
            root: PathBuf::from("/tmp/notebook"),
            sections: vec![
                Section {
                    name: "Projects".to_owned(),
                    relative_path: PathBuf::from("Projects"),
                    sections: vec![Section {
                        name: "2026".to_owned(),
                        relative_path: PathBuf::from("Projects/2026"),
                        sections: Vec::new(),
                        notes: vec![note("Q1", "Projects/2026/Q1.md")],
                    }],
                    notes: vec![note("Plan", "Projects/Plan.md")],
                },
                Section {
                    name: "Archive".to_owned(),
                    relative_path: PathBuf::from("Archive"),
                    sections: Vec::new(),
                    notes: Vec::new(),
                },
            ],
            notes: vec![note("Root", "Root.md")],
        };

        assert_eq!(
            flatten_rows(&notebook),
            vec![
                row("Projects", "Projects", 0, SidebarRowKind::Section),
                row("2026", "Projects/2026", 1, SidebarRowKind::Section),
                row("Q1", "Projects/2026/Q1.md", 2, SidebarRowKind::Note),
                row("Plan", "Projects/Plan.md", 1, SidebarRowKind::Note),
                row("Archive", "Archive", 0, SidebarRowKind::Section),
                row("Root", "Root.md", 0, SidebarRowKind::Note),
            ]
        );
    }

    #[test]
    fn flatten_rows_handles_empty_notebook() {
        let notebook = Notebook {
            root: PathBuf::from("/tmp/empty"),
            sections: Vec::new(),
            notes: Vec::new(),
        };
        assert_eq!(flatten_rows(&notebook), Vec::new());
    }

    #[test]
    fn note_target_at_selects_only_note_rows() {
        let note_path = PathBuf::from("/tmp/notebook/Projects/Plan.md");
        let entries = vec![
            SidebarEntry::Section(PathBuf::from("Projects")),
            SidebarEntry::Note(note_path.clone()),
        ];

        assert_eq!(note_target_at(&entries, 0), None);
        assert_eq!(note_target_at(&entries, 1), Some(note_path));
        assert_eq!(note_target_at(&entries, 2), None);
    }

    #[test]
    fn section_target_at_selects_only_folder_rows() {
        let entries = vec![
            SidebarEntry::Section(PathBuf::from("Projects")),
            SidebarEntry::Note(PathBuf::from("/tmp/notebook/Projects/Plan.md")),
        ];

        assert_eq!(
            section_target_at(&entries, 0),
            Some(PathBuf::from("Projects"))
        );
        assert_eq!(section_target_at(&entries, 1), None);
        assert_eq!(section_target_at(&entries, 2), None);
    }
}
