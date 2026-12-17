//! Notebook, navigation, editor, and Read-view page workflows.
//!
//! Owns folder selection, notebook application, page loading, inline title
//! commits, explicit saving and flushing, history traversal, rendering, and
//! link activation.

use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::PageContext;
use cartapacio::document::markdown::parse_markdown_with;
use cartapacio::document::note::{Note, load_note};
use cartapacio::document::preview::{AvailableLinks, LinkState, render_document_with_links};
use cartapacio::i18n::{t, tf};
use cartapacio::notebook::config::{
    ConfigDiagnostic, NotebookConfig, NotebookConfigError, NotebookConfigLoad,
    create_default_config, load_config,
};
use cartapacio::notebook::initial_page::{
    InitialPageNotice, InitialPageTarget, prepare_initial_page_with_config,
};
use cartapacio::notebook::links::{BrokenLinkReason, LinkAction, NavigationHistory, classify_link};
use cartapacio::notebook::{
    Notebook, PageChange, next_unnamed_base, page_base_from_content, page_display_title,
    remap_content_path, rename_page_with_ignored, scan_notebook_with_ignored, unnamed_page_number,
};

use super::read_view::{ImageContext, apply_preview, heading_offset};
use super::sidebar::SidebarExpansion;
use super::style::{ReadViewStyle, apply_surface_background, install_css};
use super::{
    FolderPurpose, HistoryDirection, ShellUi, ViewMode, buffer_is_modified, is_real_directory,
    is_regular_file, manage,
};

mod drafts;

pub(super) use drafts::pending_draft_title;
#[cfg(test)]
pub(super) use drafts::{draft_relative_path_is_safe, missing_link_draft_title};

/// Maps an initial-page notice to its concise user-facing toast message.
fn initial_page_notice_message(notice: &InitialPageNotice) -> String {
    match notice {
        InitialPageNotice::InvalidConfiguration => {
            t("Invalid notebook configuration; using defaults")
        }
        InitialPageNotice::ConfigurationWarning(warning) => warning.clone(),
        InitialPageNotice::ConfiguredPageUnavailable => t("Initial page not found; using defaults"),
        InitialPageNotice::TemplateUnavailable => {
            t("Page template unavailable; created page with heading only")
        }
        InitialPageNotice::CreateFailed => t("Couldn’t create page"),
    }
}

/// Maps a fatal configuration load failure to a complete localized message.
pub(super) fn config_error_message(error: &NotebookConfigError) -> String {
    match error {
        NotebookConfigError::Read { path, source } => tf(
            "Couldn’t read notebook configuration %1$s: %2$s",
            &[&path.display(), source],
        ),
        NotebookConfigError::Write { path, source } => tf(
            "Couldn’t write notebook configuration %1$s: %2$s",
            &[&path.display(), source],
        ),
        NotebookConfigError::Parse { source } => {
            tf("Notebook configuration has invalid TOML: %1$s", &[source])
        }
        NotebookConfigError::InvalidValue { key, .. } => tf(
            "Notebook configuration has an invalid value for `%1$s`",
            &[&key],
        ),
    }
}

/// Configuration, notebook snapshot, and diagnostics loaded once per activation.
struct OpenedNotebook {
    /// Scanned page tree excluding configured ignored folders.
    notebook: Notebook,
    /// Validated configuration values used for the scan and effective settings.
    config: NotebookConfig,
    /// Per-key diagnostics for valid-TOML settings that were ignored.
    diagnostics: Vec<ConfigDiagnostic>,
    /// Complete localized warning for a fatal read or parse failure.
    config_error: Option<String>,
}

/// Loads configuration once, scans with its ignored folders, and collects diagnostics.
fn load_opened_notebook(path: &Path) -> Result<OpenedNotebook, ()> {
    let (loaded, config_error) = match load_config(path) {
        Ok(loaded) => (loaded, None),
        Err(error) => (
            NotebookConfigLoad::default(),
            Some(config_error_message(&error)),
        ),
    };
    let notebook =
        scan_notebook_with_ignored(path, loaded.config.ignored_folders()).map_err(|_| ())?;
    Ok(OpenedNotebook {
        notebook,
        config: loaded.config,
        diagnostics: loaded.diagnostics,
        config_error,
    })
}

/// Resolves a link destination into the shared preview presentation state.
pub(super) fn link_state_for(
    root: &Path,
    relative: &Path,
    ignored_folders: &[PathBuf],
    destination: &str,
) -> LinkState {
    let resolution = classify_link(root, relative, destination, ignored_folders);
    match resolution.presentation {
        cartapacio::notebook::links::LinkPresentation::Available => LinkState::Available,
        cartapacio::notebook::links::LinkPresentation::Broken(reason) => {
            LinkState::broken(reason.message())
        }
    }
}

impl ShellUi {
    /// Requests opening or creating a notebook after flushing pending edits.
    pub(super) fn request_prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        if self.flush_pending_changes() {
            self.prompt_folder(purpose);
        }
    }

    pub(super) fn prompt_folder(self: &Rc<Self>, purpose: FolderPurpose) {
        let dialog = gtk::FileDialog::builder()
            .title(purpose.dialog_title())
            .accept_label(purpose.accept_label())
            .modal(true)
            .build();

        let ui = Rc::clone(self);
        let parent = ui.window.clone();
        dialog.select_folder(
            Some(&parent),
            None::<&gio::Cancellable>,
            move |result| match result {
                Ok(file) => {
                    if let Some(path) = file.path() {
                        ui.open_selected_folder(&path, purpose);
                    } else {
                        ui.show_toast(&t("Couldn’t open notebook"));
                    }
                }
                Err(error) => {
                    if !error.matches(gtk::DialogError::Dismissed) {
                        ui.show_toast(&t("Couldn’t open notebook"));
                    }
                }
            },
        );
    }

    /// Validates a chosen folder and applies it as the active notebook.
    ///
    /// A folder chosen for a new notebook is rejected if it already contains
    /// visible pages; opening an existing notebook accepts any scanned tree.
    pub(super) fn open_selected_folder(&self, path: &Path, purpose: FolderPurpose) {
        let Ok(opened) = load_opened_notebook(path) else {
            self.show_toast(&t("Couldn’t open notebook"));
            return;
        };
        if purpose == FolderPurpose::New {
            if opened.notebook.has_pages() {
                self.show_toast(&t("Folder already contains pages"));
                return;
            }
            if create_default_config(&opened.notebook.root).is_err() {
                self.show_toast(&t("Couldn’t create notebook configuration"));
            }
        }
        self.apply_notebook(opened);
    }

    pub(super) fn restore_last_notebook(&self, path: &Path) {
        match load_opened_notebook(path) {
            Ok(opened) => self.apply_notebook(opened),
            Err(()) => self.show_toast(&t("Couldn’t reopen notebook")),
        }
    }

    /// Installs a scanned notebook, resetting editor, history, task, and page state.
    fn apply_notebook(&self, opened: OpenedNotebook) {
        let OpenedNotebook {
            notebook,
            config,
            diagnostics,
            config_error,
        } = opened;
        let subtitle = notebook
            .root
            .file_name()
            .map_or_else(String::new, |name| name.to_string_lossy().into_owned());
        self.window_title.set_subtitle(&subtitle);
        {
            let mut state = self.state.borrow_mut();
            state.notebook = Some(notebook);
            state.notebook_config = config;
            state.selected_note = None;
            state.note = None;
            state.draft = false;
            state.view_mode = ViewMode::Read;
            state.save_error = None;
            state.history = NavigationHistory::default();
            state.showing_tasks = false;
            state.transient.syncing_toggle = None;
            state.pending_tasks.clear();
            state.sidebar_view = super::SidebarView::Tree;
            state.sidebar_expansion = SidebarExpansion::default();
            state.journal_month = super::current_local_month();
        }
        self.recompute_effective_settings();
        self.apply_journal_plugin_state();
        self.clear_editor();
        self.clear_title_widgets();
        self.hide_save_banner();
        self.apply_view_mode_widgets(ViewMode::Read);
        self.refresh_empty_state();
        self.refresh_sidebar();
        self.open_initial_page(&subtitle, &diagnostics, config_error.as_deref());
        self.sync_controls();
        self.save_state();
    }

    /// Opens the initial page selected by the notebook configuration or namesake flow.
    fn open_initial_page(
        &self,
        notebook_name: &str,
        diagnostics: &[ConfigDiagnostic],
        config_error: Option<&str>,
    ) {
        let (notebook, config) = {
            let state = self.state.borrow();
            let Some(notebook) = state.notebook.clone() else {
                return;
            };
            (notebook, state.notebook_config.clone())
        };
        let plan = prepare_initial_page_with_config(
            &notebook,
            notebook_name,
            Local::now().fixed_offset(),
            &config,
            diagnostics,
        );
        if let Some(message) = config_error {
            self.show_toast(message);
        }
        for notice in &plan.notices {
            self.show_toast(&initial_page_notice_message(notice));
        }
        match plan.target {
            InitialPageTarget::Open {
                content_path,
                draft,
            } => {
                self.open_note_inner(&content_path, true, None);
                if draft {
                    self.focus_title_entry();
                }
            }
            InitialPageTarget::Created { relative_path } => {
                if self.reload_notebook_from_disk() {
                    let _ = self.open_relative_note_with_mode(&relative_path, ViewMode::Edit);
                    self.focus_title_entry();
                }
            }
            InitialPageTarget::None => {}
        }
    }

    pub(super) fn clear_editor(&self) {
        self.set_editor_text("");
        self.read_view.buffer().set_text("");
        {
            let mut state = self.state.borrow_mut();
            state.preview_headings.clear();
            state.toc_state.available = false;
        }
        self.toc_panel.clear();
    }

    /// Requests opening a note after flushing pending edits.
    ///
    /// Re-selecting the already open note is a no-op.
    pub(super) fn request_open_note(self: &Rc<Self>, path: &Path) {
        {
            let state = self.state.borrow();
            if state.selected_note.as_deref() == Some(path) && state.note.is_some() {
                return;
            }
        }
        if self.flush_pending_changes() {
            self.open_note(path);
        }
    }

    /// Resolves and opens a Read view link from the active note.
    ///
    /// The shared classifier drives both presentation and activation: existing
    /// pages navigate normally, pending and missing `.md` pages open Edit
    /// drafts, existing assets launch with the system default handler, external
    /// URIs launch through the system URI handler, and broken links show a
    /// concise error toast without creating or opening files.
    pub(super) fn activate_link(self: &Rc<Self>, destination: &str, label: Option<&str>) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let Some(current) = self.state.borrow().selected_note.clone() else {
            return;
        };
        let Ok(current_rel) = current.strip_prefix(&root) else {
            return;
        };
        let ignored = self
            .state
            .borrow()
            .notebook_settings
            .ignored_folders()
            .to_vec();
        let resolution = classify_link(&root, current_rel, destination, &ignored);
        match resolution.action {
            LinkAction::OpenPage { relative_path } => {
                self.request_open_note(&root.join(relative_path));
            }
            LinkAction::OpenPendingPage { content_path } => {
                self.request_open_note(&root.join(content_path));
            }
            LinkAction::OpenMissingPage { content_path } => {
                if self.flush_pending_changes() {
                    self.open_missing_link_draft(&root.join(content_path), label);
                }
            }
            LinkAction::OpenAsset { relative_path } => {
                let file = gio::File::for_path(root.join(relative_path));
                let launcher = gtk::FileLauncher::new(Some(&file));
                let ui = Rc::clone(self);
                let parent = ui.window.clone();
                launcher.launch(Some(&parent), None::<&gio::Cancellable>, move |result| {
                    if result.is_err() {
                        ui.show_toast(&t("Couldn’t open resource"));
                    }
                });
            }
            LinkAction::OpenExternal(uri) => {
                let launcher = gtk::UriLauncher::new(&uri);
                let ui = Rc::clone(self);
                let parent = ui.window.clone();
                launcher.launch(Some(&parent), None::<&gio::Cancellable>, move |result| {
                    if result.is_err() {
                        ui.show_toast(&t("Couldn’t open link"));
                    }
                });
            }
            LinkAction::ShowError => {
                let message = resolution
                    .broken_reason()
                    .map_or_else(|| t("Link target not found"), BrokenLinkReason::message);
                self.show_toast(&message);
            }
        }
    }

    pub(super) fn history_available(&self, direction: HistoryDirection) -> bool {
        let state = self.state.borrow();
        match direction {
            HistoryDirection::Back => state.history.can_go_back(),
            HistoryDirection::Forward => state.history.can_go_forward(),
        }
    }

    pub(super) fn history_target(&self, direction: HistoryDirection) -> Option<PathBuf> {
        let state = self.state.borrow();
        match direction {
            HistoryDirection::Back => state.history.peek_back(),
            HistoryDirection::Forward => state.history.peek_forward(),
        }
        .map(Path::to_path_buf)
    }

    /// Requests back or forward navigation after flushing pending edits.
    pub(super) fn request_history(self: &Rc<Self>, direction: HistoryDirection) {
        if !self.history_available(direction) {
            return;
        }
        if self.flush_pending_changes() {
            self.perform_history(direction);
        }
    }

    /// Checks whether a logical content path names an existing content file or implicit page folder.
    pub(super) fn page_target_exists(&self, logical_path: &Path) -> bool {
        if is_regular_file(logical_path) {
            return true;
        }
        let Some(root) = self.notebook_root() else {
            return false;
        };
        let Ok(relative) = logical_path.strip_prefix(&root) else {
            return false;
        };
        let hidden = self
            .state
            .borrow()
            .notebook_settings
            .hides_relative_path(relative);
        if hidden {
            return false;
        }
        let Some(base) = page_base_from_content(relative) else {
            return false;
        };
        is_real_directory(&root.join(base))
    }

    /// Moves history and opens the target page without recording a new history entry.
    ///
    /// The target is verified before moving the history cursor so a deleted
    /// page does not strand navigation on a missing path.
    pub(super) fn perform_history(&self, direction: HistoryDirection) {
        let Some(target) = self.history_target(direction) else {
            return;
        };
        if !self.page_target_exists(&target) {
            let message = match direction {
                HistoryDirection::Back => t("Couldn’t open previous page"),
                HistoryDirection::Forward => t("Couldn’t open next page"),
            };
            self.show_toast(&message);
            return;
        }
        {
            let mut state = self.state.borrow_mut();
            match direction {
                HistoryDirection::Back => {
                    let _ = state.history.back();
                }
                HistoryDirection::Forward => {
                    let _ = state.history.forward();
                }
            }
        }
        self.open_note_inner(&target, false, None);
    }

    pub(super) fn open_note(&self, path: &Path) {
        self.open_note_inner(path, true, None);
    }

    /// Loads a page file or implicit page draft into the editor, then refreshes sidebar and controls.
    ///
    /// `record_history` is false only when traversal itself already moved the
    /// history cursor (back/forward), preventing duplicate entries.
    /// `initial_mode` overrides the default of Read for existing pages and
    /// Edit for implicit drafts when a creation flow or in-place move requires it.
    pub(super) fn open_note_inner(
        &self,
        path: &Path,
        record_history: bool,
        initial_mode: Option<ViewMode>,
    ) {
        self.title_error_label.set_visible(false);
        let content_exists = is_regular_file(path);
        let base = page_base_from_content(path);
        let implicit_exists = base.as_deref().is_some_and(is_real_directory);
        if content_exists {
            match load_note(path) {
                Ok(note) => {
                    self.set_editor_text(&note.body);
                    self.read_view.buffer().set_text("");
                    let display = page_display_title(&note.title, base.as_deref().unwrap_or(path));
                    self.set_title_widget(&note.title, base.as_deref());
                    self.window_title.set_subtitle(&display);
                    self.hide_save_banner();
                    self.set_note_state(path, Some(note), false);
                    self.content_stack.set_visible_child_name("note");
                    self.enter_view_mode(initial_mode.unwrap_or(ViewMode::Read));
                    if record_history {
                        self.state.borrow_mut().history.push(path.to_path_buf());
                    }
                }
                Err(error) => {
                    self.set_editor_text("");
                    self.read_view.buffer().set_text("");
                    self.set_note_state(path, None, false);
                    self.apply_view_mode_widgets(ViewMode::Read);
                    self.clear_title_widgets();
                    self.hide_save_banner();
                    let display = self.display_note_path(path);
                    self.note_error_page.set_description(Some(&tf(
                        "Couldn’t open %1$s: %2$s. Fix the file and try again",
                        &[&display, &super::shell::note_error_message(&error)],
                    )));
                    self.window_title.set_subtitle(&display);
                    self.content_stack.set_visible_child_name("note-error");
                }
            }
        } else if implicit_exists {
            let title = base
                .as_deref()
                .map_or_else(|| t("Untitled"), pending_draft_title);
            let draft = Note::draft(&title, "", Local::now().fixed_offset());
            self.set_editor_text("");
            self.read_view.buffer().set_text("");
            self.set_title_widget(&title, base.as_deref());
            self.window_title.set_subtitle(&title);
            self.hide_save_banner();
            self.set_note_state(path, Some(draft), true);
            self.content_stack.set_visible_child_name("note");
            self.enter_view_mode(initial_mode.unwrap_or(ViewMode::Edit));
            if record_history {
                self.state.borrow_mut().history.push(path.to_path_buf());
            }
        } else {
            self.show_toast(&t("Couldn’t open page"));
            return;
        }
        if let Some(base) = base.as_deref() {
            self.state
                .borrow_mut()
                .sidebar_expansion
                .reveal_ancestors(base);
        }
        self.refresh_sidebar();
        self.sync_controls();
    }

    /// Replaces editor text while suppressing the dirty-state callback.
    pub(super) fn set_editor_text(&self, text: &str) {
        self.state.borrow_mut().transient.loading_note = true;
        self.editor_view.buffer().set_text(text);
        self.state.borrow_mut().transient.loading_note = false;
        self.schedule_editor_restyle();
    }

    /// Replaces the inline title field text without treating it as a user edit.
    pub(super) fn set_title_entry_text(&self, text: &str) {
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text(text);
        self.state.borrow_mut().transient.title.updating = false;
    }

    /// Sets the inline title text, placeholder, and clears any previous inline error.
    pub(super) fn set_title_widget(&self, title: &str, base: Option<&Path>) {
        let placeholder = self.title_placeholder(base);
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text(title);
        self.note_title_entry
            .set_placeholder_text(Some(&placeholder));
        self.state.borrow_mut().transient.title.updating = false;
        self.title_error_label.set_visible(false);
    }

    /// Clears the inline title field and restores the generic placeholder.
    pub(super) fn clear_title_widgets(&self) {
        self.state.borrow_mut().transient.title.updating = true;
        self.note_title_entry.set_text("");
        self.note_title_entry
            .set_placeholder_text(Some(&t("Page Title")));
        self.state.borrow_mut().transient.title.updating = false;
        self.title_error_label.set_visible(false);
    }

    /// Computes the placeholder title for the current or prospective page base.
    pub(super) fn title_placeholder(&self, base: Option<&Path>) -> String {
        let Some(base) = base else {
            return t("Page Title");
        };
        let is_unnamed_base = base
            .file_name()
            .is_some_and(|name| unnamed_page_number(&name.to_string_lossy()).is_some());
        if is_unnamed_base {
            return page_display_title("", base);
        }
        if let Some(root) = self.notebook_root() {
            let parent = base.parent().unwrap_or_else(|| Path::new(""));
            if let Ok(next) = next_unnamed_base(&root, parent, Some(base)) {
                return page_display_title("", &next);
            }
        }
        page_display_title("", base)
    }

    pub(super) fn set_note_state(&self, path: &Path, note: Option<Note>, draft: bool) {
        {
            let mut state = self.state.borrow_mut();
            state.transient.loading_note = false;
            state.selected_note = Some(path.to_path_buf());
            state.note = note;
            state.draft = draft;
            state.view_mode = ViewMode::Read;
            state.showing_tasks = false;
            state.toc_state.available = false;
        }
        self.toc_panel.clear();
    }

    pub(super) fn display_note_path(&self, path: &Path) -> String {
        let root = self
            .state
            .borrow()
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone());
        root.and_then(|root| path.strip_prefix(root).ok().map(Path::to_path_buf))
            .unwrap_or_else(|| path.to_path_buf())
            .display()
            .to_string()
    }

    /// Reads the current Markdown editor buffer.
    pub(super) fn current_body(&self) -> String {
        let buffer = self.editor_view.buffer();
        buffer
            .text(&buffer.start_iter(), &buffer.end_iter(), true)
            .to_string()
    }

    /// Reports whether the editor body differs from the saved baseline.
    pub(super) fn has_pending_body(&self) -> bool {
        let body = self.current_body();
        let state = self.state.borrow();
        state
            .note
            .as_ref()
            .is_some_and(|note| buffer_is_modified(&body, &note.body))
    }

    /// Returns the trimmed title text when it differs from the saved title.
    pub(super) fn pending_title(&self) -> Option<String> {
        let trimmed = self.note_title_entry.text().trim().to_string();
        let state = self.state.borrow();
        let note = state.note.as_ref()?;
        (trimmed != note.title).then_some(trimmed)
    }

    /// Restores the inline title field to the saved page title and clears errors.
    pub(super) fn revert_title_entry(&self) {
        let title = self
            .state
            .borrow()
            .note
            .as_ref()
            .map_or_else(String::new, |note| note.title.clone());
        let base = self.selected_page_base();
        self.set_title_widget(&title, base.as_deref());
    }

    /// Commits an inline title edit through rename while flushing pending body edits first.
    pub(super) fn commit_title(&self) -> bool {
        let Some(note) = self.state.borrow().note.clone() else {
            return true;
        };
        if self.state.borrow().transient.title.updating
            || self.state.borrow().transient.title.committing
        {
            return true;
        }
        let raw = self.note_title_entry.text().to_string();
        let trimmed = raw.trim().to_string();
        if self.state.borrow().draft {
            if raw != trimmed {
                self.set_title_entry_text(&trimmed);
            }
            self.title_error_label.set_visible(false);
            return true;
        }
        if trimmed == note.title {
            if raw != trimmed {
                self.set_title_entry_text(&trimmed);
            }
            self.title_error_label.set_visible(false);
            return true;
        }
        self.state.borrow_mut().transient.title.committing = true;
        let result = (|| -> bool {
            if !self.save_body_if_pending() {
                return false;
            }
            let Some(root) = self.notebook_root() else {
                return false;
            };
            let Some(selected) = self.state.borrow().selected_note.clone() else {
                return false;
            };
            let Ok(relative) = selected.strip_prefix(&root) else {
                return false;
            };
            let Some(base) = page_base_from_content(relative) else {
                return false;
            };
            let now = Local::now().fixed_offset();
            let ignored = self
                .state
                .borrow()
                .notebook_settings
                .ignored_folders()
                .to_vec();
            match rename_page_with_ignored(&root, &base, &trimmed, now, &ignored) {
                Ok(change) => {
                    self.title_error_label.set_visible(false);
                    self.finish_inline_page_change(&change);
                    for error in &change.rewrite_errors {
                        self.show_toast(&tf(
                            "Couldn’t update links in %1$s",
                            &[&error.note_path.display()],
                        ));
                    }
                    true
                }
                Err(error) => {
                    self.title_error_label
                        .set_label(&manage::inline_message(&error));
                    self.title_error_label.set_visible(true);
                    let entry = self.note_title_entry.clone();
                    let _ = glib::idle_add_local_once(move || {
                        let _ = entry.grab_focus();
                    });
                    false
                }
            }
        })();
        self.state.borrow_mut().transient.title.committing = false;
        result
    }

    /// Updates open-page paths, history, sidebar, and title widgets after an inline rename.
    pub(super) fn finish_inline_page_change(&self, change: &PageChange) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let selected = self.state.borrow().selected_note.clone();
        let mapped = selected.as_deref().and_then(|path| {
            let relative = path.strip_prefix(&root).ok()?;
            remap_content_path(relative, &change.old_base, &change.new_base)
        });
        {
            let mut state = self.state.borrow_mut();
            state
                .history
                .remap_for_page_move_under_root(&root, &change.old_base, &change.new_base);
        }
        if !self.reload_notebook_from_disk() {
            return;
        }
        if let Some(mapped) = mapped {
            let new_path = root.join(&mapped);
            let base = page_base_from_content(&mapped);
            let loaded = if is_regular_file(&new_path) {
                load_note(&new_path).ok().map(|note| (note, false))
            } else {
                base.as_deref().map(|base| {
                    let title = page_display_title("", base);
                    (Note::draft(&title, "", Local::now().fixed_offset()), true)
                })
            };
            if let Some((note, draft)) = loaded {
                let display = page_display_title(&note.title, base.as_deref().unwrap_or(&mapped));
                self.set_title_widget(&note.title, base.as_deref());
                self.window_title.set_subtitle(&display);
                let mut state = self.state.borrow_mut();
                state.selected_note = Some(new_path);
                state.note = Some(note);
                state.draft = draft;
                state.transient.loading_note = false;
                state.showing_tasks = false;
                if let Some(base) = page_base_from_content(&mapped) {
                    state.sidebar_expansion.reveal_ancestors(&base);
                }
            }
        }
        self.refresh_sidebar();
        self.refresh_empty_state();
        self.sync_controls();
    }

    /// Saves the body only when it differs from the saved baseline.
    pub(super) fn save_body_if_pending(&self) -> bool {
        if self.has_pending_body() {
            self.perform_save()
        } else {
            true
        }
    }

    /// Flushes pending title and body edits, returning false on save failure.
    pub(super) fn flush_pending_changes(&self) -> bool {
        if self.state.borrow().draft {
            let modified = self.pending_title().is_some() || self.has_pending_body();
            if modified && !self.perform_save() {
                return false;
            }
            self.hide_save_banner();
            return true;
        }
        if self.pending_title().is_some() && !self.commit_title() {
            return false;
        }
        if self.has_pending_body() && !self.perform_save() {
            return false;
        }
        self.hide_save_banner();
        true
    }

    /// Applies mode-specific page stack and title visibility without rendering or syncing controls.
    pub(super) fn apply_view_mode_widgets(&self, mode: ViewMode) {
        match mode {
            ViewMode::Read | ViewMode::Edit => {
                self.content_stack.set_visible_child_name("note");
                self.editor_stack.set_visible_child_name(mode.stack_child());
            }
            ViewMode::Resources => {
                self.content_stack.set_visible_child_name("resources");
            }
        }
        let editing = mode == ViewMode::Edit;
        self.note_title_entry.set_visible(editing);
        if !editing {
            self.title_error_label.set_visible(false);
        }
    }

    /// Renders the current editor buffer and active capabilities into Read view.
    pub(super) fn render_read_view(&self) {
        let text = self.current_body();
        let features = self.state.borrow().features.clone();
        install_css();
        let color_theme = self.state.borrow().preferences.color_theme();
        let style = ReadViewStyle::resolve(&self.read_view, color_theme);
        apply_surface_background(&self.read_view, &self.read_surface, &style, color_theme);
        let context = style.preview_context();
        let document = parse_markdown_with(&text, &features);
        let (link_root, link_note, ignored_folders) = self.link_resolution_context();
        let preview = match (link_root.as_deref(), link_note.as_deref()) {
            (Some(root), Some(relative)) => {
                let resolver = |destination: &str| {
                    link_state_for(root, relative, &ignored_folders, destination)
                };
                render_document_with_links(&document, &features, &context, &resolver)
            }
            _ => render_document_with_links(&document, &features, &context, &AvailableLinks),
        };
        let image_context = ImageContext {
            root: link_root,
            note_relative: link_note,
            ignored_folders,
        };
        let headings = apply_preview(
            &self.read_view,
            &preview,
            &style,
            &self.read_layout,
            &image_context,
        );
        let side_panel = {
            let state = self.state.borrow();
            let root = state
                .notebook
                .as_ref()
                .map(|notebook| notebook.root.as_path());
            let relative_path = state
                .selected_note
                .as_deref()
                .and_then(|path| root.and_then(|root| path.strip_prefix(root).ok()));
            let page_context = PageContext {
                document: &document,
                relative_path,
                note: state.note.as_ref(),
                notebook_root: root,
                notebook: state.notebook.as_ref(),
            };
            features.side_panel(&page_context)
        };
        let side_panel = side_panel.filter(|panel| !panel.entries.is_empty());
        let toc_available = side_panel.is_some();
        if let Some(panel) = &side_panel {
            let weak = self.self_weak.clone();
            let on_heading: Rc<dyn Fn(usize)> = Rc::new(move |ordinal| {
                if let Some(ui) = weak.upgrade() {
                    ui.scroll_to_heading(ordinal);
                }
            });
            self.toc_panel.render(panel, &on_heading);
        } else {
            self.toc_panel.clear();
        }
        {
            let mut state = self.state.borrow_mut();
            state.preview_headings = headings;
            state.toc_state.available = toc_available;
        }
        self.sync_controls();
    }

    /// Reports whether a page is currently displayed in Read mode.
    pub(super) fn is_read_page_active(&self) -> bool {
        let state = self.state.borrow();
        state.view_mode == ViewMode::Read
            && !state.showing_tasks
            && state.selected_note.is_some()
            && state.note.is_some()
            && self.content_stack.visible_child_name().as_deref() == Some("note")
    }

    /// Re-renders the open page in Read view when a Read page is active.
    pub(super) fn rerender_read_if_active(&self) {
        if self.is_read_page_active() {
            self.render_read_view();
        }
    }

    /// Scrolls the Read view to a heading ordinal, places the cursor, and focuses it.
    pub(super) fn scroll_to_heading(&self, ordinal: usize) {
        let offset = heading_offset(&self.state.borrow().preview_headings, ordinal);
        let Some(offset) = offset else {
            return;
        };
        let buffer = self.read_view.buffer();
        let mut iter = buffer.iter_at_offset(offset);
        buffer.place_cursor(&iter);
        let view = self.read_view.clone();
        view.grab_focus();
        view.scroll_to_iter(&mut iter, 0.1, true, 0.0, 0.0);
    }

    /// Enters a page mode, rendering Read or refreshing Resources as needed.
    pub(super) fn enter_view_mode(&self, mode: ViewMode) {
        if mode == ViewMode::Read {
            self.render_read_view();
        } else if mode == ViewMode::Resources {
            self.refresh_resources_view();
        } else {
            self.schedule_editor_restyle();
        }
        self.state.borrow_mut().view_mode = mode;
        self.apply_view_mode_widgets(mode);
        self.sync_controls();
    }

    /// Toggles Read and Edit modes, flushing pending edits before leaving Edit.
    pub(super) fn toggle_edit(&self) {
        let mode = self.state.borrow().view_mode;
        match mode {
            ViewMode::Read | ViewMode::Resources => {
                self.enter_view_mode(ViewMode::Edit);
                self.focus_editor_view();
            }
            ViewMode::Edit => {
                if self.flush_pending_changes() {
                    self.enter_view_mode(ViewMode::Read);
                    self.focus_read_view();
                }
            }
        }
    }
}
