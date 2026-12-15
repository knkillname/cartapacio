//! Generic rendering of declarative Read-view page extras.
//!
//! Capabilities return structured [`PageExtra`] values with sections, entries,
//! and actions; this module renders them with native libadwaita expander rows
//! and accessible controls without knowing capability-specific details.

use std::rc::Rc;

use adw::prelude::*;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{
    PageExtra, PageExtraAction, PageExtraEntry, PageExtraPlacement, PageExtraSection,
};

use super::set_accessible_label;

/// Callback invoked when an actionable page-extra entry is activated.
type ActionCallback = Rc<dyn Fn(PageExtraAction)>;

/// Replaces the before-body and after-body extras containers from capability contributions.
pub(super) fn render_page_extras(
    extras: &[PageExtra],
    before: &gtk::Box,
    after: &gtk::Box,
    on_action: &ActionCallback,
) {
    clear_box(before);
    clear_box(after);
    for extra in extras {
        let widget = build_extra(extra, on_action);
        match extra.placement {
            PageExtraPlacement::BeforeBody => before.append(&widget),
            PageExtraPlacement::AfterBody => after.append(&widget),
        }
    }
    before.set_visible(before.first_child().is_some());
    after.set_visible(after.first_child().is_some());
}

/// Clears all child widgets from a generic extras container.
pub(super) fn clear_box(container: &gtk::Box) {
    while let Some(child) = container.first_child() {
        container.remove(&child);
    }
    container.set_visible(false);
}

/// Builds one collapsible page-extra panel using a boxed list and expander row.
fn build_extra(extra: &PageExtra, on_action: &ActionCallback) -> gtk::Widget {
    let list = gtk::ListBox::new();
    list.add_css_class("boxed-list");
    list.set_selection_mode(gtk::SelectionMode::None);

    let expander = adw::ExpanderRow::builder()
        .title(extra.title.clone())
        .enable_expansion(extra.collapsible)
        .expanded(extra.expanded || !extra.collapsible)
        .build();
    set_accessible_label(&expander, &extra.title);

    for section in &extra.sections {
        append_section(&expander, section, on_action);
    }
    list.append(&expander);
    list.upcast()
}

/// Appends one page-extra section and its entries to an expander row.
fn append_section(
    expander: &adw::ExpanderRow,
    section: &PageExtraSection,
    on_action: &ActionCallback,
) {
    if let Some(title) = &section.title {
        expander.add_row(&section_heading_row(title));
    }
    if section.entries.is_empty() {
        if let Some(empty_text) = &section.empty_text {
            expander.add_row(&empty_state_row(empty_text));
        }
        return;
    }
    for entry in &section.entries {
        match &entry.action {
            PageExtraAction::None => {
                expander.add_row(&fact_row(entry));
            }
            action => {
                expander.add_row(&action_row(
                    entry,
                    section.title.as_deref(),
                    action.clone(),
                    on_action,
                ));
            }
        }
    }
}

/// Builds a non-activatable row wrapping a section heading label.
fn section_heading_row(title: &str) -> gtk::ListBoxRow {
    let label = gtk::Label::builder()
        .label(title)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    label.add_css_class("heading");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_top(6);
    label.set_margin_bottom(3);
    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&label));
    row
}

/// Builds a non-activatable row wrapping a dim empty-state message.
fn empty_state_row(message: &str) -> gtk::ListBoxRow {
    let label = gtk::Label::builder()
        .label(message)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    label.add_css_class("dim-label");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_top(6);
    label.set_margin_bottom(6);
    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&label));
    row
}

/// Builds a read-only fact row with label and value columns.
fn fact_row(entry: &PageExtraEntry) -> adw::ActionRow {
    let row = adw::ActionRow::builder()
        .title(entry.label.clone())
        .subtitle(entry.detail.clone().unwrap_or_default())
        .build();
    row.set_activatable(false);
    row
}

/// Builds an activatable entry row with a full-width flat button label.
fn action_row(
    entry: &PageExtraEntry,
    section_title: Option<&str>,
    action: PageExtraAction,
    on_action: &ActionCallback,
) -> gtk::ListBoxRow {
    let button = gtk::Button::new();
    button.add_css_class("flat");
    button.set_halign(gtk::Align::Fill);
    button.set_hexpand(true);

    let content = gtk::Box::new(gtk::Orientation::Horizontal, 6);
    content.set_margin_start(entry_indent(entry.level));
    content.set_margin_top(3);
    content.set_margin_bottom(3);

    let label = gtk::Label::builder()
        .label(&entry.label)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    content.append(&label);
    if let Some(detail) = &entry.detail {
        let detail_label = gtk::Label::new(Some(detail));
        detail_label.add_css_class("dim-label");
        detail_label.set_valign(gtk::Align::Center);
        content.append(&detail_label);
    }
    button.set_child(Some(&content));

    let accessible_name = entry_accessible_name(entry, section_title);
    set_accessible_label(&button, &accessible_name);

    let callback = Rc::clone(on_action);
    button.connect_clicked(move |_| callback(action.clone()));

    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&button));
    row
}

/// Returns the horizontal indentation in pixels for an entry nesting level.
const fn entry_indent(level: u8) -> i32 {
    if level <= 1 {
        0
    } else {
        (level as i32 - 1) * 16
    }
}

/// Builds a descriptive accessible name for an actionable page-extra entry.
fn entry_accessible_name(entry: &PageExtraEntry, section_title: Option<&str>) -> String {
    match &entry.action {
        PageExtraAction::HeadingAnchor { .. } if entry.level > 0 => {
            format!("{} (heading level {})", entry.label, entry.level)
        }
        PageExtraAction::OpenPage { .. } => section_title.map_or_else(
            || format!("Open {}", entry.label),
            |section| format!("Open {} from {section}", entry.label),
        ),
        _ => entry.label.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::{entry_accessible_name, entry_indent};
    use cartapacio::capabilities::{PageExtraAction, PageExtraEntry};
    use std::path::PathBuf;

    #[test]
    fn level_indentation_is_distinct_and_compact() {
        assert_eq!(entry_indent(0), 0);
        assert_eq!(entry_indent(1), 0);
        assert_eq!(entry_indent(2), 16);
        assert_eq!(entry_indent(6), 80);
    }

    #[test]
    fn accessible_names_include_heading_levels_and_sections() {
        let heading = PageExtraEntry {
            label: "Details".to_owned(),
            detail: None,
            level: 2,
            action: PageExtraAction::HeadingAnchor { ordinal: 0 },
        };
        assert_eq!(
            entry_accessible_name(&heading, None),
            "Details (heading level 2)"
        );
        let page = PageExtraEntry {
            label: "Notes".to_owned(),
            detail: None,
            level: 0,
            action: PageExtraAction::OpenPage {
                relative_path: PathBuf::from("Notes.md"),
            },
        };
        assert_eq!(
            entry_accessible_name(&page, Some("See Also")),
            "Open Notes from See Also"
        );
    }
}
