//! Notebook Settings dialog and live per-notebook configuration changes.
//!
//! The dialog edits own settings (journal folder, page template, ignored
//! folders) and generated capability/plugin overrides. Every change saves
//! immediately through format-preserving `cartapacio.toml` updates and applies
//! live to the active notebook; failed writes keep the previous effective state.

use std::rc::Rc;

use adw::prelude::*;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::t;
use cartapacio::notebook::config::{ConfigEdit, update_config};

use crate::app::mnemonics::MnemonicAllocator;
use crate::app::{ShellUi, ViewMode};

mod controls;
mod model;
mod paths;
#[cfg(test)]
mod tests;

use controls::{
    build_override_row, build_own_settings_group, feature_mnemonic, refresh_ignored_group,
};
use model::{
    ConfigEditEffect, OverrideKind, can_open_notebook_settings, capability_group_title,
    capability_row_states, config_edit_effect, dialog_title, ignored_group_title, page_title,
    plugin_group_title, plugin_row_states,
};

impl ShellUi {
    /// Opens Notebook Settings after flushing pending page edits.
    pub(in crate::app) fn request_notebook_settings(self: &Rc<Self>) {
        let has_notebook = self.state.borrow().notebook.is_some();
        if !can_open_notebook_settings(has_notebook) {
            return;
        }
        if self.flush_pending_changes() {
            self.show_notebook_settings();
        }
    }

    /// Builds and presents the modal Notebook Settings dialog.
    pub(in crate::app) fn show_notebook_settings(self: &Rc<Self>) {
        let dialog = adw::PreferencesDialog::builder()
            .title(dialog_title())
            .content_width(480)
            .build();
        let page = adw::PreferencesPage::builder().title(page_title()).build();
        let (config, settings) = {
            let state = self.state.borrow();
            (
                state.notebook_config.clone(),
                state.notebook_settings.clone(),
            )
        };
        let mut mnemonics = MnemonicAllocator::new();
        let (own_group, journal_choose) =
            build_own_settings_group(self, &config, &settings, &mut mnemonics);

        let capability_group = adw::PreferencesGroup::builder()
            .title(capability_group_title())
            .description(t(
                "Override app-wide Markdown capabilities for this notebook",
            ))
            .build();
        for state in capability_row_states(&settings) {
            let mnemonic = mnemonics.claim(&state.label, feature_mnemonic(&state.id));
            let row = build_override_row(
                self,
                state,
                OverrideKind::Capability,
                mnemonic,
                &mut mnemonics,
            );
            capability_group.add(&row);
        }
        let plugin_group = adw::PreferencesGroup::builder()
            .title(plugin_group_title())
            .description(t("Override app-wide shell plugins for this notebook"))
            .build();
        for state in plugin_row_states(&settings) {
            let mnemonic = mnemonics.claim(&state.label, feature_mnemonic(&state.id));
            let row =
                build_override_row(self, state, OverrideKind::Plugin, mnemonic, &mut mnemonics);
            plugin_group.add(&row);
        }

        let ignored_group = adw::PreferencesGroup::builder()
            .title(ignored_group_title())
            .description(t(
                "Folders hidden from the sidebar, searches, links, and tasks",
            ))
            .build();
        refresh_ignored_group(&ignored_group, self, &mnemonics);

        page.add(&own_group);
        page.add(&ignored_group);
        page.add(&capability_group);
        page.add(&plugin_group);
        dialog.add(&page);
        dialog.present(Some(&self.window));

        let focus: gtk::Widget = journal_choose.upcast();
        let _ = glib::idle_add_local_once(move || {
            let _ = focus.grab_focus();
        });
    }

    /// Saves one notebook configuration edit and applies it live when successful.
    pub(in crate::app) fn apply_notebook_config_edit(&self, edit: &ConfigEdit) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        if let Ok(loaded) = update_config(&root, edit) {
            self.state.borrow_mut().notebook_config = loaded.config;
            self.recompute_effective_settings();
            self.apply_config_change_to_shell(edit);
            true
        } else {
            self.show_toast(&t("Couldn’t save notebook settings"));
            false
        }
    }

    /// Applies a successful configuration edit to live Read view, shell, and scans.
    fn apply_config_change_to_shell(&self, edit: &ConfigEdit) {
        match config_edit_effect(edit) {
            ConfigEditEffect::IgnoredFolders => self.apply_ignored_folder_change(),
            ConfigEditEffect::FeatureOverrides => {
                self.apply_shell_plugin_state();
                self.rerender_read_if_active();
            }
            ConfigEditEffect::SettingsOnly => {
                self.refresh_journal_calendar_if_visible();
                self.sync_controls();
            }
        }
    }

    /// Rescans after ignored-folder changes and closes an open page that became hidden.
    fn apply_ignored_folder_change(&self) {
        if self.open_page_becomes_ignored() {
            self.close_ignored_open_page();
        }
        if !self.reload_notebook_from_disk() {
            return;
        }
        self.refresh_empty_state();
        self.refresh_sidebar();
        if self.state.borrow().showing_tasks {
            self.refresh_tasks_view();
        }
        self.refresh_journal_calendar_if_visible();
        self.sync_controls();
        self.rerender_read_if_active();
    }

    /// Reports whether the currently open note path is hidden by ignored folders.
    fn open_page_becomes_ignored(&self) -> bool {
        let state = self.state.borrow();
        let Some(root) = state
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.as_path())
        else {
            return false;
        };
        let Some(selected) = state.selected_note.as_deref() else {
            return false;
        };
        selected
            .strip_prefix(root)
            .is_ok_and(|relative| state.notebook_settings.hides_relative_path(relative))
    }

    /// Clears the open page state when its path becomes ignored.
    fn close_ignored_open_page(&self) {
        {
            let mut state = self.state.borrow_mut();
            state.selected_note = None;
            state.note = None;
            state.draft = false;
            state.view_mode = ViewMode::Read;
            state.save_error = None;
        }
        self.clear_editor();
        self.clear_title_widgets();
        self.hide_save_banner();
        self.apply_view_mode_widgets(ViewMode::Read);
    }
}
