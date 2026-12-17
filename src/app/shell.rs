//! Save handling, shell controls, persistence, focus, and toast feedback.
//!
//! These methods update persistent page state, refresh sidebar/task controls,
//! restore notebook snapshots, and coordinate focus and window state.

use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::document::note::{NoteError, save_note};
use cartapacio::i18n::{t, tf};
use cartapacio::notebook::settings::{NotebookSettings, PageTemplateResolution};
use cartapacio::notebook::{
    Notebook, materialize_draft_note, page_base_from_content, page_display_title,
    scan_notebook_with_ignored,
};
use cartapacio::plugins::TASKS_EXPLORER_ID;
use cartapacio::storage::state::AppState;

use super::mnemonics::mnemonic_label;
use super::plugins::tasks_explorer::tasks_toggle_available;
use super::sidebar::{SidebarExpansion, SidebarToggleCallback, rebuild_sidebar};
use super::{
    APP_ID, HeaderGroups, ShellUi, SyncingToggle, ViewMode, buffer_is_modified,
    page_menu_available, set_accessible_label, toc_panel_visible, toc_toggle_available,
};

/// Retains existing page branches for a notebook or resets expansion when none is open.
pub(super) fn prepare_sidebar_expansion(
    expansion: &mut SidebarExpansion,
    notebook: Option<&Notebook>,
) -> SidebarExpansion {
    if let Some(notebook) = notebook {
        expansion.retain_existing(&notebook.pages);
    } else {
        *expansion = SidebarExpansion::default();
    }
    expansion.clone()
}

/// Maps a note error to a complete localized save-failure message.
pub(super) fn note_error_message(error: &NoteError) -> String {
    match error {
        NoteError::Read { path, source } => {
            tf("Couldn’t read %1$s: %2$s", &[&path.display(), source])
        }
        NoteError::Write { path, source } => {
            tf("Couldn’t save %1$s: %2$s", &[&path.display(), source])
        }
        NoteError::InvalidUtf8(_) => t("This page is not valid UTF-8"),
        NoteError::InvalidFrontMatter { source } => tf("Malformed page metadata: %1$s", &[source]),
        NoteError::FrontMatterNotMapping => t("Page metadata must be a mapping"),
        NoteError::NotNote => t("This file is not a Cartapacio page"),
        NoteError::InvalidManagedField { field } => tf("Invalid page field: %1$s", &[field]),
        NoteError::InvalidTimestamp { field, value } => {
            tf("Invalid timestamp in %1$s: %2$s", &[field, value])
        }
        NoteError::Serialize { source } => tf("Couldn’t save page metadata: %1$s", &[source]),
    }
}

impl ShellUi {
    /// Saves the current buffer explicitly through the note module and updates the saved baseline.
    ///
    /// Unmodified bodies and titles are skipped for both saved pages and
    /// in-memory drafts so reverting edits or leaving an unedited draft writes
    /// nothing. Drafts use [`materialize_draft_note`] to create missing parent
    /// folders safely and write a marker-valid note without injecting a heading,
    /// then reload the notebook and select the materialized page. Returns false
    /// only when writing fails, showing the persistent save-failure banner.
    pub(super) fn perform_save(&self) -> bool {
        let (path, note, draft) = {
            let state = self.state.borrow();
            (state.selected_note.clone(), state.note.clone(), state.draft)
        };
        let (Some(path), Some(note)) = (path, note) else {
            return true;
        };
        let body = self.current_body();
        let body_changed = buffer_is_modified(&body, &note.body);
        let entry_title = self.note_title_entry.text().trim().to_string();
        let title_changed = draft && entry_title != note.title;
        if !body_changed && !title_changed {
            return true;
        }
        let now = Local::now().fixed_offset();
        if draft {
            let Some(root) = self.notebook_root() else {
                self.record_save_message(&t("Couldn’t determine the notebook folder"));
                return false;
            };
            let Ok(relative) = path.strip_prefix(&root) else {
                self.record_save_message(&t("The draft path is outside the notebook"));
                return false;
            };
            let hidden = self
                .state
                .borrow()
                .notebook_settings
                .hides_relative_path(relative);
            if hidden {
                self.record_save_message(&t("The page is inside an ignored folder"));
                return false;
            }
            match materialize_draft_note(&root, relative, &entry_title, &body, now) {
                Ok(saved) => {
                    {
                        let mut state = self.state.borrow_mut();
                        state.note = Some(saved.clone());
                        state.draft = false;
                        state.save_error = None;
                    }
                    self.hide_save_banner();
                    let _ = self.reload_notebook_from_disk();
                    let base = page_base_from_content(relative);
                    if let Some(base) = base.as_deref() {
                        self.state
                            .borrow_mut()
                            .sidebar_expansion
                            .reveal_ancestors(base);
                    }
                    self.set_title_widget(&saved.title, base.as_deref());
                    let display =
                        page_display_title(&saved.title, base.as_deref().unwrap_or(relative));
                    self.window_title.set_subtitle(&display);
                    self.refresh_sidebar();
                    self.refresh_empty_state();
                    self.sync_controls();
                    true
                }
                Err(error) => {
                    self.record_save_message(&super::manage::inline_message(&error));
                    false
                }
            }
        } else {
            let mut updated = note;
            updated.body = body;
            match save_note(&path, &mut updated, now) {
                Ok(()) => {
                    {
                        let mut state = self.state.borrow_mut();
                        state.note = Some(updated);
                        state.save_error = None;
                    }
                    self.hide_save_banner();
                    self.sync_controls();
                    true
                }
                Err(error) => {
                    self.record_save_error(&error);
                    false
                }
            }
        }
    }

    /// Shows the persistent save-failure banner with the latest error detail.
    pub(super) fn record_save_error(&self, error: &NoteError) {
        self.record_save_message(&note_error_message(error));
    }

    /// Shows the persistent save-failure banner for a preformatted error message.
    pub(super) fn record_save_message(&self, message: &str) {
        self.state.borrow_mut().save_error = Some(message.to_owned());
        self.save_banner.set_tooltip_text(Some(message));
        self.save_banner.set_revealed(true);
    }

    /// Hides the save-failure banner and clears its error state.
    pub(super) fn hide_save_banner(&self) {
        self.state.borrow_mut().save_error = None;
        self.save_banner.set_tooltip_text(None);
        self.save_banner.set_revealed(false);
    }

    /// Rebuilds sidebar rows from the current notebook and replaces the row index map.
    pub(super) fn refresh_sidebar(&self) {
        self.refresh_sidebar_focusing(None);
    }

    /// Rebuilds sidebar rows while optionally restoring focus to a branch disclosure.
    fn refresh_sidebar_focusing(&self, focus_disclosure: Option<&Path>) {
        let (notebook, active, expansion) = {
            let mut state = self.state.borrow_mut();
            let notebook = state.notebook.clone();
            let active = state.selected_note.clone();
            let expansion =
                prepare_sidebar_expansion(&mut state.sidebar_expansion, notebook.as_ref());
            if notebook.is_none() {
                state.sidebar_entries.clear();
            }
            (notebook, active, expansion)
        };
        let Some(notebook) = notebook else {
            self.sidebar_list.remove_all();
            return;
        };
        let weak = self.self_weak.clone();
        let on_toggle: SidebarToggleCallback = Rc::new(move |base_path| {
            if let Some(ui) = weak.upgrade() {
                ui.toggle_sidebar_branch(base_path);
            }
        });
        let entries = rebuild_sidebar(
            &self.sidebar_list,
            &notebook,
            &expansion,
            active.as_deref(),
            focus_disclosure,
            &on_toggle,
        );
        self.state.borrow_mut().sidebar_entries = entries;
    }

    /// Toggles a page branch's disclosure state and restores focus after refresh.
    pub(super) fn toggle_sidebar_branch(&self, base_path: &Path) {
        self.state.borrow_mut().sidebar_expansion.toggle(base_path);
        self.refresh_sidebar_focusing(Some(base_path));
    }

    /// Updates widget visibility, sensitivity, labels, and accessible names to match shell state.
    ///
    /// Called after any state transition so header controls always reflect
    /// whether a notebook, note, history, or tasks view is active.
    pub(super) fn sync_controls(&self) {
        let (
            has_notebook,
            has_note,
            mode,
            show_history,
            can_back,
            can_forward,
            showing_tasks,
            tasks_enabled,
            toc_available,
            toc_open,
        ) = {
            let state = self.state.borrow();
            (
                state.notebook.is_some(),
                state.note.is_some() && state.selected_note.is_some(),
                state.view_mode,
                state.history.len() > 1,
                state.history.can_go_back(),
                state.history.can_go_forward(),
                state.showing_tasks,
                state.plugins.is_active(TASKS_EXPLORER_ID),
                state.toc_state.available,
                state.toc_state.open,
            )
        };
        let tasks_available = tasks_toggle_available(has_notebook, tasks_enabled);
        let page_menu_visible = page_menu_available(has_note, showing_tasks);
        let mode_visible = has_note && !showing_tasks;
        let toc_toggle_visible = toc_toggle_available(has_note, showing_tasks, mode, toc_available);
        let resources_visible = super::resources_toggle_available(has_note, showing_tasks, mode);
        let show_toc_panel = toc_panel_visible(toc_toggle_visible, toc_open);
        self.back_button.set_visible(show_history);
        self.forward_button.set_visible(show_history);
        self.back_action.set_enabled(can_back);
        self.forward_action.set_enabled(can_forward);
        self.new_note_button.set_visible(has_notebook);
        self.new_note_action.set_enabled(has_notebook);
        self.notebook_settings_action
            .set_enabled(super::notebook_settings_action_enabled(has_notebook));
        self.note_menu_button.set_visible(page_menu_visible);
        self.properties_action.set_enabled(page_menu_visible);
        self.edit_button.set_visible(mode_visible);
        self.edit_action.set_enabled(mode_visible);
        self.tasks_toggle.set_visible(tasks_available);
        self.tasks_toggle.set_sensitive(tasks_available);
        self.set_tasks_toggle_active(showing_tasks && tasks_enabled);
        self.toc_toggle.set_visible(toc_toggle_visible);
        self.toc_toggle.set_sensitive(toc_toggle_visible);
        self.toc_action.set_enabled(toc_toggle_visible);
        self.set_toc_toggle_active(show_toc_panel);
        self.toc_split.set_show_sidebar(show_toc_panel);
        self.resources_toggle.set_visible(resources_visible);
        self.resources_toggle.set_sensitive(resources_visible);
        self.set_resources_toggle_active(resources_visible && matches!(mode, ViewMode::Resources));
        let groups = HeaderGroups::empty()
            .maybe(HeaderGroups::NAVIGATION, show_history)
            .maybe(HeaderGroups::CREATION, has_notebook)
            .maybe(HeaderGroups::PAGE, page_menu_visible)
            .maybe(
                HeaderGroups::VIEW,
                tasks_available || toc_toggle_visible || resources_visible,
            )
            .maybe(HeaderGroups::MODE, mode_visible);
        self.header_separators.sync_visibility(groups);
        match mode {
            ViewMode::Read | ViewMode::Resources => {
                let edit_label = t("Edit");
                self.edit_button_content
                    .set_icon_name("document-edit-symbolic");
                self.edit_button_content
                    .set_label(&mnemonic_label(&edit_label, Some('E')));
                self.edit_button.set_tooltip_text(Some(&t("Edit Markdown")));
                set_accessible_label(&self.edit_button, &t("Edit Page"));
            }
            ViewMode::Edit => {
                let done_label = t("Done");
                self.edit_button_content
                    .set_icon_name("object-select-symbolic");
                self.edit_button_content
                    .set_label(&mnemonic_label(&done_label, Some('D')));
                self.edit_button
                    .set_tooltip_text(Some(&t("Finish Editing")));
                set_accessible_label(&self.edit_button, &t("Done Editing"));
            }
        }
        self.sync_sidebar_view();
    }

    /// Applies resolved shell plugin changes immediately across plugin surfaces.
    pub(super) fn apply_shell_plugin_state(&self) {
        self.apply_tasks_plugin_state();
        self.apply_journal_plugin_state();
        self.sync_controls();
    }

    /// Returns the canonical root of the active notebook, if any.
    pub(super) fn notebook_root(&self) -> Option<PathBuf> {
        self.state
            .borrow()
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone())
    }

    /// Re-resolves effective settings from app preferences and active notebook config.
    pub(super) fn recompute_effective_settings(&self) {
        let mut state = self.state.borrow_mut();
        let settings =
            NotebookSettings::resolve(state.preferences.requested(), &state.notebook_config);
        state.features = settings.features();
        state.plugins = settings.plugins();
        state.notebook_settings = settings;
    }

    /// Loads the configured page template body for new-page creation.
    ///
    /// Unavailable configured templates show a concise toast and return `None`
    /// so callers still create the page with its title heading.
    pub(super) fn template_body_for_new_page(&self, root: &Path) -> Option<String> {
        let resolution = self.state.borrow().notebook_settings.load_template(root);
        match resolution {
            PageTemplateResolution::NotConfigured => None,
            PageTemplateResolution::Body(body) => Some(body),
            PageTemplateResolution::Unavailable { .. } => {
                self.show_toast(&t(
                    "Page template unavailable; created page with heading only",
                ));
                None
            }
        }
    }

    /// Re-scans the active notebook using its ignored folders, showing a toast on failure.
    pub(super) fn reload_notebook_from_disk(&self) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        let ignored = self
            .state
            .borrow()
            .notebook_settings
            .ignored_folders()
            .to_vec();
        scan_notebook_with_ignored(&root, &ignored).map_or_else(
            |_| {
                self.show_toast(&t("Couldn’t refresh notebook"));
                false
            },
            |notebook| {
                self.state.borrow_mut().notebook = Some(notebook);
                self.refresh_journal_calendar_if_visible();
                true
            },
        )
    }

    /// Updates the tasks toggle without triggering its user-facing `toggled` handler.
    pub(super) fn set_tasks_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.syncing_toggle = Some(SyncingToggle::Tasks);
        self.tasks_toggle.set_active(active);
        self.state.borrow_mut().transient.syncing_toggle = None;
    }

    /// Updates the sidebar journal toggle without triggering its user-facing handler.
    pub(super) fn set_journal_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.syncing_toggle = Some(SyncingToggle::Journal);
        self.journal_toggle.set_active(active);
        self.state.borrow_mut().transient.syncing_toggle = None;
    }

    /// Updates the contents toggle without triggering its user-facing `toggled` handler.
    pub(super) fn set_toc_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.syncing_toggle = Some(SyncingToggle::Toc);
        self.toc_toggle.set_active(active);
        self.state.borrow_mut().transient.syncing_toggle = None;
    }

    /// Applies an explicit user toggle to the Contents side panel and persists it.
    pub(super) fn set_toc_open(&self, open: bool) {
        self.state.borrow_mut().toc_state.open = open;
        self.sync_controls();
        self.save_state();
    }

    /// Toggles the Contents side panel from the keyboard action.
    ///
    /// In Resources and Edit modes or Tasks view, F9 is inert and never
    /// changes the stored `toc_open` visibility.
    pub(super) fn toggle_toc(&self) {
        let open = {
            let state = self.state.borrow();
            if state.showing_tasks || state.view_mode != ViewMode::Read {
                return;
            }
            state.toc_state.open
        };
        self.set_toc_open(!open);
    }

    /// Handles user toggles of the right-hand contents side panel.
    pub(super) fn on_toc_toggled(&self, active: bool) {
        if self.state.borrow().transient.syncing_toggle == Some(SyncingToggle::Toc) {
            return;
        }
        self.set_toc_open(active);
    }

    /// Refreshes the no-page placeholder and window subtitle after notebook disk changes.
    pub(super) fn refresh_empty_state(&self) {
        let (has_selection, showing_tasks, has_pages, subtitle) = {
            let state = self.state.borrow();
            let has_pages = state.notebook.as_ref().is_some_and(Notebook::has_pages);
            let subtitle = state
                .notebook
                .as_ref()
                .and_then(|notebook| notebook.root.file_name())
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
            (
                state.selected_note.is_some(),
                state.showing_tasks,
                has_pages,
                subtitle,
            )
        };
        if has_selection || showing_tasks {
            return;
        }
        self.window_title.set_subtitle(&subtitle);
        let page = if has_pages {
            "selection"
        } else {
            "empty-notebook"
        };
        self.content_stack.set_visible_child_name(page);
    }

    /// Returns the active page's notebook-relative base path, if a page is open.
    pub(super) fn selected_page_base(&self) -> Option<PathBuf> {
        let state = self.state.borrow();
        let root = state.notebook.as_ref()?.root.as_path();
        let selected = state.selected_note.as_deref()?;
        let relative = selected.strip_prefix(root).ok()?;
        page_base_from_content(relative)
    }

    /// Returns the parent page base for a new note/folder: the active page or the notebook root.
    pub(super) fn new_note_target_base(&self) -> PathBuf {
        if self.state.borrow().showing_tasks {
            PathBuf::new()
        } else {
            self.selected_page_base().unwrap_or_default()
        }
    }

    /// Opens a notebook-relative note path in a specific mode, returning false if no notebook is open.
    pub(super) fn open_relative_note_with_mode(&self, relative: &Path, mode: ViewMode) -> bool {
        let Some(root) = self.notebook_root() else {
            return false;
        };
        self.open_note_inner(&root.join(relative), true, Some(mode));
        true
    }

    pub(super) fn show_about(&self) {
        let about = adw::AboutDialog::builder()
            .application_name("Cartapacio")
            .application_icon(APP_ID)
            .developer_name(t("Cartapacio Contributors"))
            .version(env!("CARGO_PKG_VERSION"))
            .comments(t("A native GNOME notebook for Markdown pages"))
            .build();
        about.present(Some(&self.window));
    }

    /// Focuses the inline page title field on the next idle turn.
    pub(super) fn focus_title_entry(&self) {
        let entry = self.note_title_entry.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = entry.grab_focus();
        });
    }

    /// Focuses the Markdown source editor on the next idle turn.
    pub(super) fn focus_editor_view(&self) {
        let view = self.editor_view.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = view.grab_focus();
        });
    }

    /// Focuses the Read view on the next idle turn.
    pub(super) fn focus_read_view(&self) {
        let view = self.read_view.clone();
        let _ = glib::idle_add_local_once(move || {
            let _ = view.grab_focus();
        });
    }

    pub(super) fn show_toast(&self, title: &str) {
        self.toast_overlay.add_toast(adw::Toast::new(title));
    }

    /// Persists last notebook, non-maximized geometry, and maximized flag, ignoring save errors.
    ///
    /// While maximized, the last known normal width and height are kept so
    /// unmaximizing after restart does not restore full-screen dimensions.
    pub(super) fn save_state(&self) {
        let mut state = self.state.borrow_mut();
        let Some(path) = state.state_path.clone() else {
            return;
        };

        let maximized = self.window.is_maximized();
        if !maximized {
            let width = self.window.width();
            let height = self.window.height();
            if width > 0 && height > 0 {
                state.normal_width = width;
                state.normal_height = height;
            }
        }

        let app_state = AppState {
            last_notebook: state
                .notebook
                .as_ref()
                .map(|notebook| notebook.root.clone()),
            window_width: state.normal_width,
            window_height: state.normal_height,
            maximized,
            toc_open: state.toc_state.open,
        };
        let _ = app_state.save(&path);
    }
}
