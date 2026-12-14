use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::notebook::{Notebook, Section};

#[derive(Debug, Clone, PartialEq, Eq)]
enum SidebarRowKind {
    Section,
    Note,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct SidebarRow {
    label: String,
    depth: usize,
    kind: SidebarRowKind,
}

pub(super) fn rebuild_sidebar(list: &gtk::ListBox, notebook: &Notebook) {
    list.remove_all();
    for row in flatten_rows(notebook) {
        list.append(&build_row(&row));
    }
}

fn flatten_rows(notebook: &Notebook) -> Vec<SidebarRow> {
    let mut rows = Vec::new();
    for section in &notebook.sections {
        push_section_rows(section, 0, &mut rows);
    }
    rows.extend(notebook.notes.iter().map(|note| SidebarRow {
        label: note.name.clone(),
        depth: 0,
        kind: SidebarRowKind::Note,
    }));
    rows
}

fn push_section_rows(section: &Section, depth: usize, rows: &mut Vec<SidebarRow>) {
    rows.push(SidebarRow {
        label: section.name.clone(),
        depth,
        kind: SidebarRowKind::Section,
    });
    for child in &section.sections {
        push_section_rows(child, depth + 1, rows);
    }
    rows.extend(section.notes.iter().map(|note| SidebarRow {
        label: note.name.clone(),
        depth: depth + 1,
        kind: SidebarRowKind::Note,
    }));
}

fn build_row(row: &SidebarRow) -> gtk::ListBoxRow {
    let list_row = gtk::ListBoxRow::new();
    list_row.set_activatable(false);
    list_row.set_selectable(false);

    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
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
        .label(&row.label)
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    if row.kind == SidebarRowKind::Section {
        label.add_css_class("heading");
    }
    if row.label.chars().count() > 20 {
        label.set_tooltip_text(Some(&row.label));
    }
    container.append(&label);

    list_row.set_child(Some(&container));
    list_row
}

#[cfg(test)]
mod tests {
    use super::{SidebarRow, SidebarRowKind, flatten_rows};
    use cartapacio::notebook::{NoteEntry, Notebook, Section};
    use std::path::PathBuf;

    fn note(name: &str, relative: &str) -> NoteEntry {
        NoteEntry {
            name: name.to_owned(),
            relative_path: PathBuf::from(relative),
        }
    }

    fn row(label: &str, depth: usize, kind: SidebarRowKind) -> SidebarRow {
        SidebarRow {
            label: label.to_owned(),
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
                row("Projects", 0, SidebarRowKind::Section),
                row("2026", 1, SidebarRowKind::Section),
                row("Q1", 2, SidebarRowKind::Note),
                row("Plan", 1, SidebarRowKind::Note),
                row("Archive", 0, SidebarRowKind::Section),
                row("Root", 0, SidebarRowKind::Note),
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
}
