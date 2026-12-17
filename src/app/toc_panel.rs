//! Right-hand table-of-contents side panel widgets and entry rendering.
//!
//! The panel is a native libadwaita sidebar rendered beside the Read view.
//! Capability contributions describe the panel title and entries without
//! depending on GTK; this module renders them as accessible flat buttons with
//! heading-level indentation and routes activation to heading navigation.

use std::rc::Rc;

use adw::prelude::*;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{SidePanel, SidePanelAction, SidePanelEntry};
use cartapacio::i18n::{t, tf};

use super::set_accessible_label;

/// Callback invoked with a heading ordinal when a contents entry is activated.
pub(super) type HeadingCallback = Rc<dyn Fn(usize)>;

/// Widgets composing the right-hand table-of-contents side panel.
pub(super) struct TocPanel {
    /// Scrolled panel root inserted into the overlay split view.
    pub(super) root: gtk::Widget,
    /// Header label showing the capability-provided panel title.
    pub(super) title: gtk::Label,
    /// Boxed list holding rendered contents entry rows.
    pub(super) list: gtk::ListBox,
}

/// Builds the empty right-hand contents panel shell.
pub(super) fn build_toc_panel() -> TocPanel {
    let container = gtk::Box::new(gtk::Orientation::Vertical, 8);
    container.set_margin_start(12);
    container.set_margin_end(12);
    container.set_margin_top(12);
    container.set_margin_bottom(12);
    container.set_hexpand(true);
    container.set_vexpand(true);

    let title = gtk::Label::builder()
        .label(t("Contents"))
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    title.add_css_class("heading");

    let list = gtk::ListBox::new();
    list.add_css_class("boxed-list");
    list.set_selection_mode(gtk::SelectionMode::None);
    list.set_hexpand(true);
    list.set_vexpand(true);
    set_accessible_label(&list, &t("Table of Contents"));

    container.append(&title);
    container.append(&list);

    let scrolled = gtk::ScrolledWindow::new();
    scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    scrolled.set_hexpand(true);
    scrolled.set_vexpand(true);
    scrolled.set_child(Some(&container));

    TocPanel {
        root: scrolled.upcast(),
        title,
        list,
    }
}

impl TocPanel {
    /// Replaces panel entries with the current capability side-panel content.
    pub(super) fn render(&self, panel: &SidePanel, on_heading: &HeadingCallback) {
        self.title.set_label(&panel.title);
        set_accessible_label(&self.list, &panel.title);
        self.clear();
        for entry in &panel.entries {
            self.list.append(&entry_row(entry, on_heading));
        }
    }

    /// Removes all rendered entry rows from the panel.
    pub(super) fn clear(&self) {
        while let Some(child) = self.list.first_child() {
            self.list.remove(&child);
        }
    }
}

/// Builds one keyboard- and pointer-activatable contents entry row.
fn entry_row(entry: &SidePanelEntry, on_heading: &HeadingCallback) -> gtk::ListBoxRow {
    let button = gtk::Button::new();
    button.add_css_class("flat");
    button.set_halign(gtk::Align::Fill);
    button.set_hexpand(true);

    let content = gtk::Box::new(gtk::Orientation::Horizontal, 6);
    content.set_margin_start(toc_indent(entry.level));
    content.set_margin_top(3);
    content.set_margin_bottom(3);
    content.set_margin_end(6);

    let label = gtk::Label::builder()
        .label(&entry.label)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    content.append(&label);
    button.set_child(Some(&content));

    let accessible_name = entry_accessible_name(entry);
    set_accessible_label(&button, &accessible_name);

    match &entry.action {
        SidePanelAction::HeadingAnchor { ordinal } => {
            let callback = Rc::clone(on_heading);
            let ordinal = *ordinal;
            button.connect_clicked(move |_| callback(ordinal));
        }
        SidePanelAction::None => {
            button.set_sensitive(false);
        }
    }

    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&button));
    row
}

/// Returns the horizontal indentation in pixels for a heading level.
const fn toc_indent(level: u8) -> i32 {
    if level <= 1 {
        0
    } else {
        (level as i32 - 1) * 16
    }
}

/// Builds a descriptive accessible name for a contents entry.
fn entry_accessible_name(entry: &SidePanelEntry) -> String {
    tf("%1$s (heading level %2$d)", &[&entry.label, &entry.level])
}

#[cfg(test)]
mod tests {
    use super::{entry_accessible_name, toc_indent};
    use cartapacio::capabilities::{SidePanelAction, SidePanelEntry};

    #[test]
    fn toc_entries_expose_level_indentation_and_accessible_names() {
        assert_eq!(toc_indent(1), 0);
        assert_eq!(toc_indent(2), 16);
        assert_eq!(toc_indent(6), 80);
        let entry = SidePanelEntry {
            label: "Details".to_owned(),
            level: 2,
            action: SidePanelAction::HeadingAnchor { ordinal: 3 },
        };
        assert_eq!(entry_accessible_name(&entry), "Details (heading level 2)");
    }
}
