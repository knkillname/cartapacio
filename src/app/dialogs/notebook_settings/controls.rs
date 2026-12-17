//! Widget construction and callbacks for the Notebook Settings dialog.
//!
//! Own-setting rows use candidate pickers from [`super::paths`], and generated
//! override rows reuse the shared feature switch-row helper while adding
//! notebook override write/reset behavior.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::{t, tf};
use cartapacio::notebook::config::{ConfigEdit, NotebookConfig};
use cartapacio::notebook::settings::NotebookSettings;

use crate::app::manage::ActionDialog;
use crate::app::mnemonics::{
    MnemonicAllocator, configure_mnemonic_button, mnemonic_label, plain_label,
};
use crate::app::{ShellUi, set_accessible_label};

use super::model::{OverrideKind, OverrideRowState, own_group_title};
use super::paths::{
    ignored_folder_candidates, journal_folder_candidates, journal_subtitle,
    template_page_candidates, template_subtitle,
};

/// Returns the preferred access key for a registered capability or plugin row.
pub(super) fn feature_mnemonic(id: &str) -> Option<char> {
    match id {
        "toc" => Some('T'),
        "math" => Some('L'),
        "mermaid" => Some('M'),
        "page-information" => Some('I'),
        "journal" => Some('J'),
        "tasks-explorer" => Some('E'),
        _ => None,
    }
}

/// Builds one accessible switch row and wires its toggle callback.
pub(super) fn build_feature_row(
    label: &str,
    mnemonic: Option<char>,
    description: &str,
    reason: Option<&str>,
    requested: bool,
    available: bool,
    on_toggle: impl Fn(bool) + 'static,
) -> adw::SwitchRow {
    let row = adw::SwitchRow::builder()
        .title(mnemonic_label(label, mnemonic))
        .use_underline(true)
        .subtitle(feature_subtitle(description, reason))
        .active(requested)
        .build();
    row.set_sensitive(available);
    set_accessible_label(&row, &plain_label(label));
    row.connect_active_notify(move |row| on_toggle(row.is_active()));
    row
}

/// Formats a feature row subtitle from its description and optional unavailable reason.
pub(super) fn feature_subtitle(description: &str, reason: Option<&str>) -> String {
    reason.map_or_else(
        || description.to_owned(),
        |reason| tf("%1$s — %2$s", &[&description, &reason]),
    )
}

/// Allocates a unique access key for a chooser button label.
pub(super) fn claim_choose_mnemonic(mnemonics: &mut MnemonicAllocator) -> Option<char> {
    mnemonics.claim(&t("Choose…"), Some('h'))
}

/// Builds one generated override row with a reset action shown while overridden.
pub(super) fn build_override_row(
    ui: &Rc<ShellUi>,
    state: OverrideRowState,
    kind: OverrideKind,
    mnemonic: Option<char>,
    mnemonics: &mut MnemonicAllocator,
) -> adw::SwitchRow {
    let reverting = Rc::new(Cell::new(false));
    let row_weak: Rc<RefCell<Option<glib::WeakRef<adw::SwitchRow>>>> = Rc::new(RefCell::new(None));
    let reset_weak: Rc<RefCell<Option<glib::WeakRef<gtk::Button>>>> = Rc::new(RefCell::new(None));
    let description = if state.overridden {
        tf("%1$s — Notebook override", &[&state.description])
    } else {
        tf("%1$s — Inherits Global Default", &[&state.description])
    };
    let id_toggle = state.id.clone();
    let ui_toggle = Rc::clone(ui);
    let row_weak_toggle = Rc::clone(&row_weak);
    let reset_weak_toggle = Rc::clone(&reset_weak);
    let reverting_toggle = Rc::clone(&reverting);
    let row = build_feature_row(
        &state.label,
        mnemonic,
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

    let reset = gtk::Button::new();
    let reset_accessible = tf("Use Global Default for %1$s", &[&plain_label(&state.label)]);
    let reset_label = t("Use Global Default");
    configure_mnemonic_button(
        &reset,
        &reset_label,
        mnemonics.claim(&reset_label, Some('U')),
        &reset_accessible,
    );
    reset.add_css_class("flat");
    reset.set_valign(gtk::Align::Center);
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
    title_mnemonic: Option<char>,
    subtitle: &str,
    button_label: &str,
    button_mnemonic: Option<char>,
    accessible_label: &str,
) -> (adw::ActionRow, gtk::Button) {
    let row = adw::ActionRow::builder()
        .title(mnemonic_label(title, title_mnemonic))
        .use_underline(true)
        .subtitle(subtitle)
        .build();
    set_accessible_label(&row, &plain_label(title));
    let button = gtk::Button::new();
    configure_mnemonic_button(&button, button_label, button_mnemonic, accessible_label);
    button.set_valign(gtk::Align::Center);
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
    let action = Rc::new(ActionDialog::new(heading, &t("Select")));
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
            action_click.set_error(&t("Choose a path"));
            return;
        };
        let index = usize::try_from(row.index()).ok();
        let Some(candidate) = index.and_then(|index| candidates.get(index).cloned()) else {
            action_click.set_error(&t("Choose a path"));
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
    mnemonic: Option<char>,
    choose_mnemonic: Option<char>,
) -> (adw::ActionRow, gtk::Button) {
    let journal_label = t("Journal Folder");
    let choose_label = t("Choose…");
    let (journal_row, journal_choose) = build_button_row(
        &journal_label,
        mnemonic,
        &journal_subtitle(config, settings),
        &choose_label,
        choose_mnemonic,
        &t("Choose Journal Folder"),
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
            ui_journal.show_toast(&t("No folders available"));
            return;
        }
        let ui_choice = Rc::clone(&ui_journal);
        let row_weak_choice = journal_row_weak.clone();
        show_choice_dialog(
            &ui_choice,
            &t("Journal Folder"),
            candidates,
            move |ui, path| {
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
            },
        );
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
fn build_template_row(
    ui: &Rc<ShellUi>,
    config: &NotebookConfig,
    mnemonic: Option<char>,
    choose_mnemonic: Option<char>,
    clear_mnemonic: Option<char>,
) -> adw::ActionRow {
    let template_label = t("Page Template");
    let choose_label = t("Choose…");
    let (template_row, template_choose) = build_button_row(
        &template_label,
        mnemonic,
        &template_subtitle(config),
        &choose_label,
        choose_mnemonic,
        &t("Choose Page Template"),
    );
    let clear_template = gtk::Button::new();
    let clear_label = t("Clear");
    configure_mnemonic_button(
        &clear_template,
        &clear_label,
        clear_mnemonic,
        &t("Clear Page Template"),
    );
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
            ui_template.show_toast(&t("No readable pages available"));
            return;
        }
        let ui_choice = Rc::clone(&ui_template);
        let row_weak_choice = template_row_weak_choose.clone();
        let clear_weak_choice = clear_weak_choose.clone();
        show_choice_dialog(
            &ui_choice,
            &t("Page Template"),
            candidates,
            move |ui, path| {
                let edit = ConfigEdit::SetPageTemplate(Some(path.to_string_lossy().into_owned()));
                if ui.apply_notebook_config_edit(&edit) {
                    refresh_template_controls(&row_weak_choice, &clear_weak_choice, ui);
                }
            },
        );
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
    mnemonics: &mut MnemonicAllocator,
) -> (adw::PreferencesGroup, gtk::Button) {
    let own_group = adw::PreferencesGroup::builder()
        .title(own_group_title())
        .description(t("Own settings saved in this notebook’s cartapacio.toml"))
        .build();
    let journal_label = t("Journal Folder");
    let journal_mnemonic = mnemonics.claim(&journal_label, Some('F'));
    let journal_choose_mnemonic = claim_choose_mnemonic(mnemonics);
    let (journal_row, journal_choose) = build_journal_row(
        ui,
        config,
        settings,
        journal_mnemonic,
        journal_choose_mnemonic,
    );
    own_group.add(&journal_row);
    let template_label = t("Page Template");
    let template_mnemonic = mnemonics.claim(&template_label, Some('P'));
    let clear_label = t("Clear");
    let clear_mnemonic = mnemonics.claim(&clear_label, Some('C'));
    let template_choose_mnemonic = claim_choose_mnemonic(mnemonics);
    let template_row = build_template_row(
        ui,
        config,
        template_mnemonic,
        template_choose_mnemonic,
        clear_mnemonic,
    );
    own_group.add(&template_row);
    (own_group, journal_choose)
}

/// Rebuilds ignored-folder rows from the active effective settings.
pub(super) fn refresh_ignored_group(
    group: &adw::PreferencesGroup,
    ui: &Rc<ShellUi>,
    mnemonics: &MnemonicAllocator,
) {
    // AdwPreferencesGroup stores rows in an internal box, so `first_child()`
    // would return that non-row widget and `remove()` would ignore it forever.
    while let Some(row) = group.row(0) {
        group.remove(&row);
    }
    let ignored = ui
        .state
        .borrow()
        .notebook_settings
        .ignored_folders()
        .to_vec();
    let add_row = adw::ActionRow::builder()
        .title(t("Add Ignored Folder"))
        .subtitle(t(
            "Hide an existing folder and its subtree without deleting files",
        ))
        .build();
    let mut allocator = mnemonics.clone();
    let add_button = gtk::Button::new();
    let add_label = t("Add…");
    configure_mnemonic_button(
        &add_button,
        &add_label,
        allocator.claim(&add_label, Some('A')),
        &t("Add Ignored Folder"),
    );
    add_button.set_valign(gtk::Align::Center);
    add_row.add_suffix(&add_button);
    add_row.set_activatable_widget(Some(&add_button));
    let ui_add = Rc::clone(ui);
    let group_weak = group.downgrade();
    let base_add = mnemonics.clone();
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
            ui_add.show_toast(&t("No folders available to ignore"));
            return;
        }
        let ui_choice = Rc::clone(&ui_add);
        let group_weak_choice = group_weak.clone();
        let base_choice = base_add.clone();
        show_choice_dialog(
            &ui_choice,
            &t("Ignored Folder"),
            candidates,
            move |ui, path| {
                let edit = ConfigEdit::AddIgnoredFolder(path.to_string_lossy().into_owned());
                if ui.apply_notebook_config_edit(&edit)
                    && let Some(group) = group_weak_choice.upgrade()
                {
                    refresh_ignored_group(&group, ui, &base_choice);
                }
            },
        );
    });
    group.add(&add_row);

    for folder in ignored {
        let title = folder.display().to_string();
        let row = adw::ActionRow::builder().title(&title).build();
        let remove = gtk::Button::new();
        let remove_label = t("Remove");
        configure_mnemonic_button(
            &remove,
            &remove_label,
            allocator.claim(&remove_label, Some('R')),
            &tf("Remove %1$s from Ignored Folders", &[&title]),
        );
        remove.set_valign(gtk::Align::Center);
        row.add_suffix(&remove);
        row.set_activatable_widget(Some(&remove));
        let group_weak = group.downgrade();
        let ui_remove = Rc::clone(ui);
        let base_remove = mnemonics.clone();
        remove.connect_clicked(move |_| {
            let edit = ConfigEdit::RemoveIgnoredFolder(folder.to_string_lossy().into_owned());
            if ui_remove.apply_notebook_config_edit(&edit)
                && let Some(group) = group_weak.upgrade()
            {
                refresh_ignored_group(&group, &ui_remove, &base_remove);
            }
        });
        group.add(&row);
    }
}
