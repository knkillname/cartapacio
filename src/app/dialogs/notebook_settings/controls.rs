//! Widget construction and callbacks for the Notebook Settings dialog.
//!
//! Own-setting rows use candidate pickers from [`super::paths`], and generated
//! override rows reuse the shared switch-row helper from Preferences while
//! adding notebook override write/reset behavior.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::notebook::config::{ConfigEdit, NotebookConfig};
use cartapacio::notebook::settings::NotebookSettings;

use crate::app::dialogs::preferences::build_feature_row;
use crate::app::manage::ActionDialog;
use crate::app::{ShellUi, set_accessible_label};

use super::model::{OWN_GROUP_TITLE, OverrideKind, OverrideRowState};
use super::paths::{
    ignored_folder_candidates, journal_folder_candidates, journal_subtitle,
    template_page_candidates, template_subtitle,
};

/// Builds one generated override row with a reset action shown while overridden.
pub(super) fn build_override_row(
    ui: &Rc<ShellUi>,
    state: OverrideRowState,
    kind: OverrideKind,
) -> adw::SwitchRow {
    let reverting = Rc::new(Cell::new(false));
    let row_weak: Rc<RefCell<Option<glib::WeakRef<adw::SwitchRow>>>> = Rc::new(RefCell::new(None));
    let reset_weak: Rc<RefCell<Option<glib::WeakRef<gtk::Button>>>> = Rc::new(RefCell::new(None));
    let description = if state.overridden {
        format!("{} — Notebook override", state.description)
    } else {
        format!("{} — Inherits Preferences", state.description)
    };
    let id_toggle = state.id.clone();
    let ui_toggle = Rc::clone(ui);
    let row_weak_toggle = Rc::clone(&row_weak);
    let reset_weak_toggle = Rc::clone(&reset_weak);
    let reverting_toggle = Rc::clone(&reverting);
    let row = build_feature_row(
        &state.label,
        &description,
        state.reason.as_deref(),
        state.effective,
        state.available,
        move |active| {
            if reverting_toggle.get() {
                return;
            }
            let edit = kind.set_edit(&id_toggle, active);
            if ui_toggle.apply_notebook_config_edit(&edit) {
                let overridden = {
                    let state = ui_toggle.state.borrow();
                    kind.is_overridden(&state.notebook_settings, &id_toggle)
                };
                if let Some(button) = reset_weak_toggle
                    .borrow()
                    .as_ref()
                    .and_then(glib::WeakRef::upgrade)
                {
                    button.set_visible(overridden);
                }
            } else {
                let effective = {
                    let state = ui_toggle.state.borrow();
                    state.notebook_settings.is_enabled(&id_toggle)
                };
                reverting_toggle.set(true);
                if let Some(row) = row_weak_toggle
                    .borrow()
                    .as_ref()
                    .and_then(glib::WeakRef::upgrade)
                {
                    row.set_active(effective);
                }
                reverting_toggle.set(false);
            }
        },
    );
    *row_weak.borrow_mut() = Some(row.downgrade());

    let reset = gtk::Button::with_label("Use Global Preference");
    reset.add_css_class("flat");
    set_accessible_label(
        &reset,
        &format!("Use Global Preference for {}", state.label),
    );
    reset.set_visible(state.overridden);
    *reset_weak.borrow_mut() = Some(reset.downgrade());
    row.add_suffix(&reset);

    let ui_reset = Rc::clone(ui);
    let row_weak_reset = Rc::clone(&row_weak);
    let reverting_reset = Rc::clone(&reverting);
    let id_reset = state.id;
    reset.connect_clicked(move |button| {
        let edit = kind.remove_edit(&id_reset);
        if ui_reset.apply_notebook_config_edit(&edit) {
            let effective = {
                let state = ui_reset.state.borrow();
                state.notebook_settings.is_enabled(&id_reset)
            };
            reverting_reset.set(true);
            if let Some(row) = row_weak_reset
                .borrow()
                .as_ref()
                .and_then(glib::WeakRef::upgrade)
            {
                row.set_active(effective);
            }
            reverting_reset.set(false);
            button.set_visible(false);
        }
    });
    row
}

/// Builds an action row with a trailing button and accessible label.
fn build_button_row(
    title: &str,
    subtitle: &str,
    button_label: &str,
    accessible_label: &str,
) -> (adw::ActionRow, gtk::Button) {
    let row = adw::ActionRow::builder()
        .title(title)
        .subtitle(subtitle)
        .build();
    let button = gtk::Button::with_label(button_label);
    set_accessible_label(&button, accessible_label);
    row.add_suffix(&button);
    row.set_activatable_widget(Some(&button));
    (row, button)
}

/// Shows a keyboard-accessible list dialog for choosing one candidate path.
fn show_choice_dialog(
    ui: &Rc<ShellUi>,
    heading: &str,
    candidates: Vec<PathBuf>,
    on_choose: impl Fn(&Rc<ShellUi>, &Path) + 'static,
) {
    let action = Rc::new(ActionDialog::new(heading, "Select"));
    let list = gtk::ListBox::new();
    list.add_css_class("boxed-list");
    list.set_selection_mode(gtk::SelectionMode::Single);
    list.set_activate_on_single_click(false);
    for candidate in &candidates {
        let row = gtk::ListBoxRow::new();
        row.set_activatable(true);
        row.set_selectable(true);
        let label = gtk::Label::builder()
            .label(candidate.display().to_string())
            .xalign(0.0)
            .hexpand(true)
            .build();
        label.set_margin_start(12);
        label.set_margin_end(12);
        label.set_margin_top(8);
        label.set_margin_bottom(8);
        row.set_child(Some(&label));
        list.append(&row);
    }
    let first_row = list.row_at_index(0);
    if let Some(row) = &first_row {
        list.select_row(Some(row));
    }
    let scrolled = gtk::ScrolledWindow::new();
    scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    scrolled.set_min_content_height(160);
    scrolled.set_propagate_natural_height(true);
    scrolled.set_child(Some(&list));
    action.add_body(&scrolled);

    let action_enter = Rc::clone(&action);
    list.connect_row_activated(move |_, _| action_enter.confirm.emit_clicked());
    let ui_click = Rc::clone(ui);
    let action_click = Rc::clone(&action);
    let list_click = list.clone();
    action.confirm.connect_clicked(move |_| {
        let Some(row) = list_click.selected_row() else {
            action_click.set_error("Choose a path");
            return;
        };
        let index = usize::try_from(row.index()).ok();
        let Some(candidate) = index.and_then(|index| candidates.get(index).cloned()) else {
            action_click.set_error("Choose a path");
            return;
        };
        action_click.dialog.close();
        on_choose(&ui_click, &candidate);
    });

    action.present(&ui.window);
    let focus_target: gtk::Widget =
        first_row.map_or_else(|| list.clone().upcast(), glib::object::Cast::upcast);
    let _ = glib::idle_add_local_once(move || {
        let _ = focus_target.grab_focus();
    });
}

/// Builds the journal-folder action row and chooser callback.
fn build_journal_row(
    ui: &Rc<ShellUi>,
    config: &NotebookConfig,
    settings: &NotebookSettings,
) -> (adw::ActionRow, gtk::Button) {
    let (journal_row, journal_choose) = build_button_row(
        "Journal Folder",
        &journal_subtitle(config, settings),
        "Choose…",
        "Choose Journal Folder",
    );
    let ui_journal = Rc::clone(ui);
    let journal_row_weak = journal_row.downgrade();
    journal_choose.connect_clicked(move |_| {
        let (notebook, settings) = {
            let state = ui_journal.state.borrow();
            (state.notebook.clone(), state.notebook_settings.clone())
        };
        let Some(notebook) = notebook else {
            return;
        };
        let candidates = journal_folder_candidates(&notebook, &settings);
        if candidates.is_empty() {
            ui_journal.show_toast("No folders available");
            return;
        }
        let ui_choice = Rc::clone(&ui_journal);
        let row_weak_choice = journal_row_weak.clone();
        show_choice_dialog(&ui_choice, "Journal Folder", candidates, move |ui, path| {
            let edit = ConfigEdit::SetJournalFolder(Some(path.to_string_lossy().into_owned()));
            if ui.apply_notebook_config_edit(&edit)
                && let Some(row) = row_weak_choice.upgrade()
            {
                let subtitle = {
                    let state = ui.state.borrow();
                    journal_subtitle(&state.notebook_config, &state.notebook_settings)
                };
                row.set_subtitle(&subtitle);
            }
        });
    });
    (journal_row, journal_choose)
}

/// Updates the template row subtitle and clear action from current settings.
fn refresh_template_controls(
    row: &glib::WeakRef<adw::ActionRow>,
    clear: &glib::WeakRef<gtk::Button>,
    ui: &ShellUi,
) {
    let (subtitle, configured) = {
        let state = ui.state.borrow();
        (
            template_subtitle(&state.notebook_config),
            state.notebook_config.page_template().is_some(),
        )
    };
    if let Some(row) = row.upgrade() {
        row.set_subtitle(&subtitle);
    }
    if let Some(button) = clear.upgrade() {
        button.set_sensitive(configured);
    }
}

/// Builds the page-template action row with choose and clear callbacks.
fn build_template_row(ui: &Rc<ShellUi>, config: &NotebookConfig) -> adw::ActionRow {
    let (template_row, template_choose) = build_button_row(
        "Page Template",
        &template_subtitle(config),
        "Choose…",
        "Choose Page Template",
    );
    let clear_template = gtk::Button::with_label("Clear");
    set_accessible_label(&clear_template, "Clear Page Template");
    clear_template.set_sensitive(config.page_template().is_some());
    clear_template.set_valign(gtk::Align::Center);
    template_row.add_suffix(&clear_template);
    let template_row_weak = template_row.downgrade();
    let clear_weak = clear_template.downgrade();
    let template_row_weak_choose = template_row_weak.clone();
    let clear_weak_choose = clear_weak.clone();
    let ui_template = Rc::clone(ui);
    template_choose.connect_clicked(move |_| {
        let (notebook, settings) = {
            let state = ui_template.state.borrow();
            (state.notebook.clone(), state.notebook_settings.clone())
        };
        let Some(notebook) = notebook else {
            return;
        };
        let candidates = template_page_candidates(&notebook, &settings);
        if candidates.is_empty() {
            ui_template.show_toast("No readable pages available");
            return;
        }
        let ui_choice = Rc::clone(&ui_template);
        let row_weak_choice = template_row_weak_choose.clone();
        let clear_weak_choice = clear_weak_choose.clone();
        show_choice_dialog(&ui_choice, "Page Template", candidates, move |ui, path| {
            let edit = ConfigEdit::SetPageTemplate(Some(path.to_string_lossy().into_owned()));
            if ui.apply_notebook_config_edit(&edit) {
                refresh_template_controls(&row_weak_choice, &clear_weak_choice, ui);
            }
        });
    });
    let ui_clear = Rc::clone(ui);
    clear_template.connect_clicked(move |_| {
        if ui_clear.apply_notebook_config_edit(&ConfigEdit::SetPageTemplate(None)) {
            refresh_template_controls(&template_row_weak, &clear_weak, &ui_clear);
        }
    });
    template_row
}

/// Builds the own-settings group and returns the first-focus button.
pub(super) fn build_own_settings_group(
    ui: &Rc<ShellUi>,
    config: &NotebookConfig,
    settings: &NotebookSettings,
) -> (adw::PreferencesGroup, gtk::Button) {
    let own_group = adw::PreferencesGroup::builder()
        .title(OWN_GROUP_TITLE)
        .description("Own settings saved in this notebook's cartapacio.toml")
        .build();
    let (journal_row, journal_choose) = build_journal_row(ui, config, settings);
    own_group.add(&journal_row);
    let template_row = build_template_row(ui, config);
    own_group.add(&template_row);
    (own_group, journal_choose)
}

/// Rebuilds ignored-folder rows from the active effective settings.
pub(super) fn refresh_ignored_group(group: &adw::PreferencesGroup, ui: &Rc<ShellUi>) {
    while let Some(child) = group.first_child() {
        group.remove(&child);
    }
    let ignored = ui
        .state
        .borrow()
        .notebook_settings
        .ignored_folders()
        .to_vec();
    let add_row = adw::ActionRow::builder()
        .title("Add Ignored Folder")
        .subtitle("Hide an existing folder and its subtree without deleting files")
        .build();
    let add_button = gtk::Button::with_label("Add…");
    set_accessible_label(&add_button, "Add Ignored Folder");
    add_row.add_suffix(&add_button);
    add_row.set_activatable_widget(Some(&add_button));
    let ui_add = Rc::clone(ui);
    let group_weak = group.downgrade();
    add_button.connect_clicked(move |_| {
        let (notebook, config, settings) = {
            let state = ui_add.state.borrow();
            (
                state.notebook.clone(),
                state.notebook_config.clone(),
                state.notebook_settings.clone(),
            )
        };
        let Some(notebook) = notebook else {
            return;
        };
        let candidates = ignored_folder_candidates(&notebook, &config, &settings);
        if candidates.is_empty() {
            ui_add.show_toast("No folders available to ignore");
            return;
        }
        let ui_choice = Rc::clone(&ui_add);
        let group_weak_choice = group_weak.clone();
        show_choice_dialog(&ui_choice, "Ignored Folder", candidates, move |ui, path| {
            let edit = ConfigEdit::AddIgnoredFolder(path.to_string_lossy().into_owned());
            if ui.apply_notebook_config_edit(&edit)
                && let Some(group) = group_weak_choice.upgrade()
            {
                refresh_ignored_group(&group, ui);
            }
        });
    });
    group.add(&add_row);

    for folder in ignored {
        let title = folder.display().to_string();
        let row = adw::ActionRow::builder().title(&title).build();
        let remove = gtk::Button::with_label("Remove");
        set_accessible_label(&remove, &format!("Remove {title} from Ignored Folders"));
        row.add_suffix(&remove);
        row.set_activatable_widget(Some(&remove));
        let group_weak = group.downgrade();
        let ui_remove = Rc::clone(ui);
        remove.connect_clicked(move |_| {
            let edit = ConfigEdit::RemoveIgnoredFolder(folder.to_string_lossy().into_owned());
            if ui_remove.apply_notebook_config_edit(&edit)
                && let Some(group) = group_weak.upgrade()
            {
                refresh_ignored_group(&group, &ui_remove);
            }
        });
        group.add(&row);
    }
}
