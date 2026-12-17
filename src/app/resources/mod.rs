//! Temporary Resource Explorer mode for the open page's owned assets.
//!
//! The explorer lists only the open page's managed resources in a HIG grid or
//! list presentation, loads bounded image thumbnails or symbolic fallback
//! icons, and supports Add…, Rename…, Delete with Undo, view switching, and
//! operating-system default-handler activation. Mutations delegate to the
//! UI-independent resource store and reload the notebook when a pending page
//! note is materialized.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::{Rc, Weak};

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::document::note::load_note;
use cartapacio::i18n::{t, tf};
use cartapacio::notebook::links::LinkRewriteError;
use cartapacio::notebook::resources::{
    DeletedResource, add_resources, delete_resource, list_resources, rename_resource_with_ignored,
    restore_deleted_resource,
};
use cartapacio::notebook::{
    NoteManagementError, Page, PathProblem, page_base_from_content, page_content_path,
    page_display_title,
};

use super::{ShellUi, SyncingToggle, ViewMode, set_accessible_label};

#[cfg(test)]
mod tests;
mod view;

/// Presentation mode of the Resource Explorer content area.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub(super) enum ResourceView {
    /// Thumbnail and symbolic-icon tile grid.
    #[default]
    Grid,
    /// Scrollable list with path, kind, and size metadata.
    List,
}

/// Widget bundle and per-page entry state for the Resource Explorer.
pub(super) struct ResourceExplorer {
    /// Root widget inserted as the main content stack's `resources` child.
    pub(super) root: gtk::Box,
    /// Switches between the empty placeholder and content views.
    stack: gtk::Stack,
    /// Switches between grid and list presentations.
    view_stack: gtk::Stack,
    grid: gtk::FlowBox,
    list: gtk::ListBox,
    add_button: gtk::Button,
    empty_add_button: gtk::Button,
    grid_toggle: gtk::ToggleButton,
    list_toggle: gtk::ToggleButton,
    entries: RefCell<Vec<PathBuf>>,
    view: Cell<ResourceView>,
    syncing_view: Cell<bool>,
}

/// Builds the Resource Explorer widgets without connecting shell callbacks.
pub(super) fn build_resources_page() -> ResourceExplorer {
    let root = gtk::Box::new(gtk::Orientation::Vertical, 0);
    root.set_hexpand(true);
    root.set_vexpand(true);

    let header = gtk::Box::new(gtk::Orientation::Horizontal, 8);
    header.set_margin_start(18);
    header.set_margin_end(18);
    header.set_margin_top(12);
    header.set_margin_bottom(8);
    let title = gtk::Label::builder()
        .label(t("Resources"))
        .xalign(0.0)
        .hexpand(true)
        .build();
    title.add_css_class("title-4");
    header.append(&title);

    let grid_toggle = gtk::ToggleButton::new();
    grid_toggle.set_icon_name("view-grid-symbolic");
    grid_toggle.set_tooltip_text(Some(&t("Grid View")));
    set_accessible_label(&grid_toggle, &t("Grid View"));
    grid_toggle.set_active(true);
    header.append(&grid_toggle);

    let list_toggle = gtk::ToggleButton::new();
    list_toggle.set_icon_name("view-list-symbolic");
    list_toggle.set_tooltip_text(Some(&t("List View")));
    set_accessible_label(&list_toggle, &t("List View"));
    header.append(&list_toggle);

    let add_button = gtk::Button::builder()
        .label(t("Add…"))
        .tooltip_text(t("Add Resources"))
        .build();
    set_accessible_label(&add_button, &t("Add Resources"));
    header.append(&add_button);
    root.append(&header);

    let stack = gtk::Stack::new();
    stack.set_hexpand(true);
    stack.set_vexpand(true);

    let (empty, empty_add_button) = build_resource_empty_page();

    let grid = gtk::FlowBox::new();
    grid.set_selection_mode(gtk::SelectionMode::Single);
    grid.set_activate_on_single_click(true);
    grid.set_homogeneous(true);
    grid.set_min_children_per_line(2);
    grid.set_max_children_per_line(6);
    grid.set_column_spacing(6);
    grid.set_row_spacing(6);
    grid.set_margin_start(12);
    grid.set_margin_end(12);
    grid.set_margin_top(6);
    grid.set_margin_bottom(12);
    grid.set_valign(gtk::Align::Start);
    grid.set_hexpand(true);
    set_accessible_label(&grid, &t("Resources Grid"));

    let grid_scroll = gtk::ScrolledWindow::new();
    grid_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    grid_scroll.set_hexpand(true);
    grid_scroll.set_vexpand(true);
    grid_scroll.set_child(Some(&grid));

    let list = gtk::ListBox::new();
    list.set_selection_mode(gtk::SelectionMode::Single);
    list.set_activate_on_single_click(true);
    list.add_css_class("boxed-list");
    list.set_margin_start(18);
    list.set_margin_end(18);
    list.set_margin_top(6);
    list.set_margin_bottom(18);
    set_accessible_label(&list, &t("Resources List"));

    let list_scroll = gtk::ScrolledWindow::new();
    list_scroll.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    list_scroll.set_hexpand(true);
    list_scroll.set_vexpand(true);
    list_scroll.set_child(Some(&list));

    let view_stack = gtk::Stack::new();
    view_stack.set_hexpand(true);
    view_stack.set_vexpand(true);
    view_stack.add_named(&grid_scroll, Some("grid"));
    view_stack.add_named(&list_scroll, Some("list"));
    view_stack.set_visible_child_name("grid");

    stack.add_named(&empty, Some("empty"));
    stack.add_named(&view_stack, Some("content"));
    stack.set_visible_child_name("empty");
    root.append(&stack);

    ResourceExplorer {
        root,
        stack,
        view_stack,
        grid,
        list,
        add_button,
        empty_add_button,
        grid_toggle,
        list_toggle,
        entries: RefCell::new(Vec::new()),
        view: Cell::new(ResourceView::Grid),
        syncing_view: Cell::new(false),
    }
}

/// Builds the empty-state status page and its Add… action button.
fn build_resource_empty_page() -> (adw::StatusPage, gtk::Button) {
    let empty = adw::StatusPage::new();
    empty.set_icon_name(Some("folder-symbolic"));
    empty.set_title(&t("No Resources"));
    empty.set_description(Some(&t(
        "Add images or files to this page’s bundle to see them here",
    )));
    let empty_add_button = gtk::Button::builder()
        .label(t("Add…"))
        .halign(gtk::Align::Center)
        .tooltip_text(t("Add Resources"))
        .build();
    empty_add_button.add_css_class("pill");
    empty_add_button.add_css_class("suggested-action");
    set_accessible_label(&empty_add_button, &t("Add Resources"));
    empty.set_child(Some(&empty_add_button));
    (empty, empty_add_button)
}

/// Connects header toggle, Add, view controls, and activation callbacks.
pub(super) fn connect_resources_ui(ui: &Rc<ShellUi>) {
    let ui_toggle = Rc::clone(ui);
    ui.resources_toggle
        .connect_toggled(move |toggle| ui_toggle.on_resources_toggled(toggle.is_active()));

    for button in [&ui.resources.add_button, &ui.resources.empty_add_button] {
        let ui_add = Rc::clone(ui);
        button.connect_clicked(move |_| ui_add.request_add_resources());
    }

    let ui_grid = Rc::clone(ui);
    ui.resources.grid_toggle.connect_toggled(move |toggle| {
        ui_grid.on_resource_view_toggled(ResourceView::Grid, toggle.is_active());
    });
    let ui_list = Rc::clone(ui);
    ui.resources.list_toggle.connect_toggled(move |toggle| {
        ui_list.on_resource_view_toggled(ResourceView::List, toggle.is_active());
    });

    let ui_activate_grid = Rc::clone(ui);
    ui.resources.grid.connect_child_activated(move |_, child| {
        let index = usize::try_from(child.index()).ok();
        let relative = index.and_then(|index| {
            ui_activate_grid
                .resources
                .entries
                .borrow()
                .get(index)
                .cloned()
        });
        if let Some(relative) = relative {
            ui_activate_grid.open_resource(&relative);
        }
    });

    let ui_activate_list = Rc::clone(ui);
    ui.resources.list.connect_row_activated(move |_, row| {
        let index = usize::try_from(row.index()).ok();
        let relative = index.and_then(|index| {
            ui_activate_list
                .resources
                .entries
                .borrow()
                .get(index)
                .cloned()
        });
        if let Some(relative) = relative {
            ui_activate_list.open_resource(&relative);
        }
    });
}

impl ShellUi {
    /// Updates the header Resources toggle without triggering its handler.
    pub(super) fn set_resources_toggle_active(&self, active: bool) {
        self.state.borrow_mut().transient.syncing_toggle = Some(SyncingToggle::Resources);
        self.resources_toggle.set_active(active);
        self.state.borrow_mut().transient.syncing_toggle = None;
    }

    /// Handles user activation of the temporary Resources mode toggle.
    pub(super) fn on_resources_toggled(self: &Rc<Self>, active: bool) {
        if self.state.borrow().transient.syncing_toggle == Some(SyncingToggle::Resources) {
            return;
        }
        if active {
            if self.state.borrow().note.is_none() {
                self.set_resources_toggle_active(false);
                return;
            }
            if !self.flush_pending_changes() {
                self.set_resources_toggle_active(false);
                return;
            }
            self.enter_view_mode(ViewMode::Resources);
        } else if self.state.borrow().view_mode == ViewMode::Resources {
            self.enter_view_mode(ViewMode::Read);
        }
    }

    /// Updates grid/list presentation while keeping the controls mutually exclusive.
    pub(super) fn set_resource_view(&self, view: ResourceView) {
        self.resources.view.set(view);
        self.resources.syncing_view.set(true);
        self.resources
            .grid_toggle
            .set_active(view == ResourceView::Grid);
        self.resources
            .list_toggle
            .set_active(view == ResourceView::List);
        self.resources.syncing_view.set(false);
        let child = match view {
            ResourceView::Grid => "grid",
            ResourceView::List => "list",
        };
        self.resources.view_stack.set_visible_child_name(child);
    }

    /// Handles user toggles of grid or list presentation controls.
    pub(super) fn on_resource_view_toggled(&self, view: ResourceView, active: bool) {
        if self.resources.syncing_view.get() {
            return;
        }
        if active {
            self.set_resource_view(view);
        } else if self.resources.view.get() == view {
            // Never leave both view controls unselected.
            self.set_resource_view(view);
        }
    }

    /// Returns the open page's root and base path when a scanned page exists.
    fn resource_page(&self) -> Option<(PathBuf, Page, Vec<PathBuf>)> {
        let state = self.state.borrow();
        let root = state.notebook.as_ref()?.root.clone();
        let selected = state.selected_note.as_deref()?;
        let relative = selected.strip_prefix(&root).ok()?;
        let base = page_base_from_content(relative)?;
        let page = state.notebook.as_ref()?.find_page(&base)?.clone();
        let ignored = state.notebook_settings.ignored_folders().to_vec();
        Some((root, page, ignored))
    }

    /// Returns the open page's root and base path even for an unsaved draft.
    fn resource_root_and_base(&self) -> Option<(PathBuf, PathBuf)> {
        let state = self.state.borrow();
        let root = state.notebook.as_ref()?.root.clone();
        let selected = state.selected_note.as_deref()?;
        let relative = selected.strip_prefix(&root).ok()?;
        let base = page_base_from_content(relative)?;
        Some((root, base))
    }

    /// Rebuilds the Resource Explorer from the open page's current bundle.
    pub(super) fn refresh_resources_view(&self) {
        let entries_and_context = self.resource_page().and_then(|(root, page, ignored)| {
            let entries = list_resources(&root, &page, &ignored).ok()?;
            Some((root, page.base_path, entries))
        });
        let Some((root, page_base, entries)) = entries_and_context else {
            self.resources.clear_entries();
            return;
        };
        self.resources
            .set_entries(&root, &page_base, &entries, &self.self_weak);
    }

    /// Opens one resource with the operating system default handler.
    pub(super) fn open_resource(&self, relative: &Path) {
        let Some((root, page_base)) = self.resource_root_and_base() else {
            return;
        };
        let full = root.join(page_base).join(relative);
        let file = gio::File::for_path(full);
        let launcher = gtk::FileLauncher::new(Some(&file));
        let ui = self.self_weak.upgrade();
        let Some(ui) = ui else {
            return;
        };
        let parent = ui.window.clone();
        launcher.launch(Some(&parent), None::<&gio::Cancellable>, move |result| {
            if result.is_err() {
                ui.show_toast(&t("Couldn’t open resource"));
            }
        });
    }

    /// Opens a multi-file chooser and copies selected files into the current bundle.
    pub(super) fn request_add_resources(self: &Rc<Self>) {
        let dialog = gtk::FileDialog::builder()
            .title(t("Add Resources"))
            .modal(true)
            .build();
        let ui = Rc::clone(self);
        let parent = ui.window.clone();
        dialog.open_multiple(
            Some(&parent),
            None::<&gio::Cancellable>,
            move |result| match result {
                Ok(model) => {
                    let mut paths = Vec::new();
                    for index in 0..model.n_items() {
                        let path = model
                            .item(index)
                            .and_then(|item| item.downcast::<gio::File>().ok())
                            .and_then(|file| file.path());
                        if let Some(path) = path {
                            paths.push(path);
                        }
                    }
                    if !paths.is_empty() {
                        ui.add_resources_from_paths(&paths);
                    }
                }
                Err(error) => {
                    if !error.matches(gtk::DialogError::Dismissed) {
                        ui.show_toast(&t("Couldn’t add resources"));
                    }
                }
            },
        );
    }

    /// Adds chosen source files and refreshes the explorer and notebook tree.
    fn add_resources_from_paths(&self, paths: &[PathBuf]) {
        let Some((root, page_base)) = self.resource_root_and_base() else {
            return;
        };
        let now = Local::now().fixed_offset();
        match add_resources(&root, &page_base, paths, now) {
            Ok(result) => {
                self.after_resource_mutation(&page_base, result.materialized);
            }
            Err(error) => self.show_toast(&resource_error_message(&error)),
        }
    }

    /// Refreshes page and explorer state after a successful resource mutation.
    fn after_resource_mutation(&self, page_base: &Path, materialized: bool) {
        let root = self.notebook_root();
        let _ = self.reload_notebook_from_disk();
        if materialized && let Some(root) = root.as_deref() {
            let content_path = root.join(page_content_path(page_base));
            let is_selected =
                self.state.borrow().selected_note.as_deref() == Some(content_path.as_path());
            if is_selected
                && self.state.borrow().draft
                && let Ok(note) = load_note(&content_path)
            {
                {
                    let mut state = self.state.borrow_mut();
                    state.note = Some(note.clone());
                    state.draft = false;
                    state.save_error = None;
                }
                self.set_title_widget(&note.title, Some(page_base));
                let display = page_display_title(&note.title, page_base);
                self.window_title.set_subtitle(&display);
                self.hide_save_banner();
            }
        }
        if let Some(base) = page_base_from_content(&page_content_path(page_base)) {
            self.state
                .borrow_mut()
                .sidebar_expansion
                .reveal_ancestors(&base);
        }
        self.refresh_sidebar();
        self.refresh_resources_view();
        self.sync_controls();
    }

    /// Shows the inline-error rename dialog for one resource.
    pub(super) fn request_rename_resource(self: &Rc<Self>, relative: &Path) {
        let dialog = adw::Dialog::builder()
            .title(t("Rename Resource"))
            .content_width(380)
            .build();
        let header = adw::HeaderBar::new();
        header.set_show_start_title_buttons(false);
        header.set_show_end_title_buttons(false);
        let cancel = gtk::Button::with_label(&t("Cancel"));
        let rename = gtk::Button::with_label(&t("Rename"));
        rename.add_css_class("suggested-action");
        header.pack_start(&cancel);
        header.pack_end(&rename);

        let content = gtk::Box::new(gtk::Orientation::Vertical, 8);
        content.set_margin_start(18);
        content.set_margin_end(18);
        content.set_margin_top(12);
        content.set_margin_bottom(18);
        let entry = gtk::Entry::new();
        entry.set_text(
            &relative
                .file_name()
                .map_or_else(String::new, |name| name.to_string_lossy().into_owned()),
        );
        entry.set_hexpand(true);
        set_accessible_label(&entry, &t("New resource name"));
        let error_label = gtk::Label::builder()
            .xalign(0.0)
            .wrap(true)
            .hexpand(true)
            .visible(false)
            .build();
        error_label.add_css_class("error");
        content.append(&entry);
        content.append(&error_label);

        let toolbar = adw::ToolbarView::new();
        toolbar.add_top_bar(&header);
        toolbar.set_content(Some(&content));
        dialog.set_child(Some(&toolbar));

        let dialog_cancel = dialog.clone();
        cancel.connect_clicked(move |_| {
            dialog_cancel.close();
        });

        let relative_owned = relative.to_path_buf();
        let ui_apply = Rc::clone(self);
        let dialog_ok = dialog.clone();
        let entry_apply = entry.clone();
        let error_apply = error_label;
        let apply = move || {
            let new_name = entry_apply.text().to_string();
            match ui_apply.apply_resource_rename(&relative_owned, &new_name) {
                Ok(()) => {
                    dialog_ok.close();
                }
                Err(message) => {
                    error_apply.set_label(&message);
                    error_apply.set_visible(true);
                    entry_apply.grab_focus();
                }
            }
        };
        let apply_click = apply.clone();
        rename.connect_clicked(move |_| apply_click());
        let apply_enter = apply;
        entry.connect_activate(move |_| apply_enter());

        dialog.present(Some(&self.window));
        let _ = glib::idle_add_local_once(move || {
            let _ = entry.grab_focus();
        });
    }

    /// Validates and applies one resource rename, returning inline error text.
    fn apply_resource_rename(&self, relative: &Path, new_name: &str) -> Result<(), String> {
        let Some((root, page_base)) = self.resource_root_and_base() else {
            return Err(t("The page is no longer open"));
        };
        let now = Local::now().fixed_offset();
        let ignored = self
            .state
            .borrow()
            .notebook_settings
            .ignored_folders()
            .to_vec();
        match rename_resource_with_ignored(&root, &page_base, relative, new_name, now, &ignored) {
            Ok(change) => {
                self.after_resource_mutation(&page_base, change.materialized);
                for error in &change.rewrite_errors {
                    self.report_rewrite_error(error);
                }
                Ok(())
            }
            Err(error) => {
                if resource_rename_failure_uses_toast(&error) {
                    self.show_toast(&resource_error_message(&error));
                }
                Err(resource_inline_error(&error))
            }
        }
    }

    /// Reports a single link-rewrite failure after a resource rename.
    fn report_rewrite_error(&self, error: &LinkRewriteError) {
        self.show_toast(&tf(
            "Couldn’t update links in %1$s",
            &[&error.note_path.display()],
        ));
    }

    /// Deletes a resource and offers a toast with exact-byte Undo.
    pub(super) fn perform_delete_resource(self: &Rc<Self>, relative: &Path) {
        let Some((root, page_base)) = self.resource_root_and_base() else {
            return;
        };
        let now = Local::now().fixed_offset();
        match delete_resource(&root, &page_base, relative, now) {
            Ok(deleted) => {
                self.after_resource_mutation(&page_base, true);
                self.show_deleted_resource_toast(root, deleted);
            }
            Err(error) => self.show_toast(&resource_error_message(&error)),
        }
    }

    /// Shows the `Resource deleted` toast with a one-shot Undo restore action.
    fn show_deleted_resource_toast(self: &Rc<Self>, root: PathBuf, deleted: DeletedResource) {
        let toast = adw::Toast::new(&t("Resource deleted"));
        toast.set_button_label(Some(&t("Undo")));
        let ui = Rc::clone(self);
        let restored = Rc::new(Cell::new(false));
        toast.connect_button_clicked(move |_| {
            if restored.replace(true) {
                return;
            }
            match restore_deleted_resource(&root, &deleted) {
                Ok(_) => {
                    ui.refresh_resources_view();
                }
                Err(_) => {
                    ui.show_toast(&t("Couldn’t restore resource"));
                }
            }
        });
        self.toast_overlay.add_toast(toast);
    }
}

impl ResourceExplorer {
    /// Clears grid and list entries and shows the empty placeholder.
    fn clear_entries(&self) {
        self.entries.borrow_mut().clear();
        self.grid.remove_all();
        self.list.remove_all();
        self.stack.set_visible_child_name("empty");
    }

    /// Populates both grid and list presentations with the current resource paths.
    fn set_entries(&self, root: &Path, page_base: &Path, entries: &[PathBuf], ui: &Weak<ShellUi>) {
        *self.entries.borrow_mut() = entries.to_vec();
        self.grid.remove_all();
        self.list.remove_all();
        for relative in entries {
            let tile = view::build_grid_tile(root, page_base, relative, ui);
            self.grid.append(&tile);
            let row = view::build_list_row(root, page_base, relative, ui);
            self.list.append(&row);
        }
        let page = if entries.is_empty() {
            "empty"
        } else {
            "content"
        };
        self.stack.set_visible_child_name(page);
        let child = match self.view.get() {
            ResourceView::Grid => "grid",
            ResourceView::List => "list",
        };
        self.view_stack.set_visible_child_name(child);
    }
}

/// Shows a context popover with Open, Rename…, and Delete actions.
fn show_resource_context_menu(anchor: &gtk::Widget, relative: &Path, ui: &Weak<ShellUi>) {
    let Some(ui) = ui.upgrade() else {
        return;
    };
    let popover = gtk::Popover::new();
    popover.set_has_arrow(true);
    let menu = gtk::Box::new(gtk::Orientation::Vertical, 4);
    menu.set_margin_start(6);
    menu.set_margin_end(6);
    menu.set_margin_top(6);
    menu.set_margin_bottom(6);

    let open = gtk::Button::with_label(&t("Open"));
    open.add_css_class("flat");
    set_accessible_label(&open, &tf("Open %1$s", &[&relative.display()]));
    let rename = gtk::Button::with_label(&t("Rename…"));
    rename.add_css_class("flat");
    set_accessible_label(&rename, &t("Rename Resource"));
    let delete = gtk::Button::with_label(&t("Delete"));
    delete.add_css_class("flat");
    set_accessible_label(&delete, &t("Delete Resource"));
    menu.append(&open);
    menu.append(&rename);
    menu.append(&delete);
    popover.set_child(Some(&menu));

    let open_relative = relative.to_path_buf();
    let ui_open = Rc::clone(&ui);
    let close_open = popover.clone();
    open.connect_clicked(move |_| {
        close_open.popdown();
        ui_open.open_resource(&open_relative);
    });
    let rename_relative = relative.to_path_buf();
    let ui_rename = Rc::clone(&ui);
    let close_rename = popover.clone();
    rename.connect_clicked(move |_| {
        close_rename.popdown();
        ui_rename.request_rename_resource(&rename_relative);
    });
    let delete_relative = relative.to_path_buf();
    let ui_delete = Rc::clone(&ui);
    let close_delete = popover.clone();
    delete.connect_clicked(move |_| {
        close_delete.popdown();
        ui_delete.perform_delete_resource(&delete_relative);
    });

    popover.set_parent(anchor);
    popover.connect_closed(gtk::prelude::WidgetExt::unparent);
    popover.connect_map(move |_| {
        let _ = open.grab_focus();
    });
    popover.popup();
}

/// Returns concise user-facing text for failed resource operations.
fn resource_error_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::AlreadyExists => t("A resource with that name already exists"),
        NoteManagementError::NotFound { .. } => t("The resource no longer exists"),
        NoteManagementError::SectionNotFound { .. } => t("The destination folder no longer exists"),
        NoteManagementError::InvalidPath { problem } => {
            resource_path_problem_message(problem, ResourcePathMessageForm::Toast)
        }
        NoteManagementError::Io { source, .. } => tf("Couldn’t update resource: %1$s", &[&source]),
        NoteManagementError::Note(error) => tf("Couldn’t update resource: %1$s", &[&error]),
        NoteManagementError::EmptyTitle | NoteManagementError::EmptyName => {
            t("Enter a resource name")
        }
        NoteManagementError::SameLocation => t("The resource is already there"),
        NoteManagementError::MoveIntoDescendant => t("Cannot move a resource into itself"),
        NoteManagementError::UnsupportedEntry { .. } => t("This resource cannot be managed"),
    }
}

/// Presentation style for localized resource path-problem messages.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ResourcePathMessageForm {
    /// Toast shown after a failed resource operation.
    Toast,
    /// Inline validation text shown in the rename dialog.
    Validation,
}

/// Maps typed path problems to complete localized resource messages.
fn resource_path_problem_message(problem: &PathProblem, form: ResourcePathMessageForm) -> String {
    match (form, problem) {
        (
            ResourcePathMessageForm::Toast,
            PathProblem::Hidden(_) | PathProblem::HiddenResource(_),
        ) => t("Invalid resource name: hidden entries are not allowed"),
        (
            ResourcePathMessageForm::Toast,
            PathProblem::Symlink(_) | PathProblem::PageBundleSymlink(_),
        ) => t("Invalid resource name: symbolic links are not allowed"),
        (
            ResourcePathMessageForm::Toast | ResourcePathMessageForm::Validation,
            PathProblem::ResourcePathEmpty
            | PathProblem::ResourceNameEmpty
            | PathProblem::EmptyPage,
        ) => t("Enter a resource name"),
        (
            ResourcePathMessageForm::Toast,
            PathProblem::ResourceNotRegularFile(_)
            | PathProblem::ResourceSourceNotRegularFile(_)
            | PathProblem::PageContentNotRegularFile(_),
        ) => t("Invalid resource name: only regular files are allowed"),
        (ResourcePathMessageForm::Toast, PathProblem::ResourceSourceMissingFileName(_)) => {
            t("Invalid resource name: the file name is missing")
        }
        (
            ResourcePathMessageForm::Toast,
            PathProblem::PageBundleNotDirectory(_) | PathProblem::NotRealFolder(_),
        ) => t("The resource bundle is not a folder"),
        (ResourcePathMessageForm::Toast, _) => t("Invalid resource name"),
        (
            ResourcePathMessageForm::Validation,
            PathProblem::Hidden(_) | PathProblem::HiddenResource(_),
        ) => t("Invalid name: hidden entries are not allowed"),
        (
            ResourcePathMessageForm::Validation,
            PathProblem::Symlink(_) | PathProblem::PageBundleSymlink(_),
        ) => t("Invalid name: symbolic links are not allowed"),
        (
            ResourcePathMessageForm::Validation,
            PathProblem::ResourceNotRegularFile(_)
            | PathProblem::ResourceSourceNotRegularFile(_)
            | PathProblem::PageContentNotRegularFile(_),
        ) => t("Invalid name: only regular files are allowed"),
        (ResourcePathMessageForm::Validation, _) => t("Invalid name"),
    }
}

/// Reports whether a rename failure is a runtime move/write error needing a toast.
const fn resource_rename_failure_uses_toast(error: &NoteManagementError) -> bool {
    matches!(
        error,
        NoteManagementError::Io { .. }
            | NoteManagementError::Note(_)
            | NoteManagementError::UnsupportedEntry { .. }
    )
}

/// Returns inline validation text for the rename dialog.
fn resource_inline_error(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::AlreadyExists => t("A resource with that name already exists"),
        NoteManagementError::InvalidPath { problem } => {
            resource_path_problem_message(problem, ResourcePathMessageForm::Validation)
        }
        NoteManagementError::NotFound { .. } => t("The resource no longer exists"),
        NoteManagementError::SectionNotFound { .. } => t("The destination folder does not exist"),
        other => resource_error_message(other),
    }
}
