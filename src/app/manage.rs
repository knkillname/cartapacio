//! Page management dialogs, unified page context menus, and undo flow.
//!
//! Provides the shared [`ActionDialog`] shell for rename, move, and journal
//! date prompts, a unified page context menu for every sidebar page row, and
//! handlers that route mutations through `cartapacio::notebook` before
//! refreshing the notebook, sidebar, open page, history, and placeholders.
//! Deletes keep a complete subtree snapshot in the undo toast until its
//! button or dismissal consumes it.

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::{t, tf};
use cartapacio::notebook::{
    DeletedPage, NoteManagementError, Page, PageChange, PathProblem,
    create_untitled_note_with_template, current_page_title, delete_page, move_page_with_ignored,
    page_base_from_content, page_is_within, remap_content_path, rename_page_with_ignored,
    restore_deleted_page,
};

use super::mnemonics::{MnemonicAllocator, mnemonic_button, mnemonic_label, plain_label};
use super::{ShellUi, ViewMode, menu_label, set_accessible_label};

/// Unified page context-menu labels and per-popover action names.
pub(super) const PAGE_CONTEXT_MENU_ITEMS: [(&str, &str); 5] = [
    ("_New Subpage", "new-note"),
    ("_Rename…", "rename-note"),
    ("_Move…", "move-note"),
    ("_Properties", "properties"),
    ("_Delete", "delete-note"),
];

/// Shared modal dialog shell with a body area and inline validation message.
pub(super) struct ActionDialog {
    /// The underlying libadwaita dialog.
    pub(super) dialog: adw::Dialog,
    /// Affirmative action button shared by Enter activation and validation handlers.
    pub(super) confirm: gtk::Button,
    /// Container for dialog-specific inputs such as entries or a calendar.
    body: gtk::Box,
    /// Warning row hidden until validation or operation failure sets a message.
    error_box: gtk::Box,
    /// Label displaying the current inline error.
    error_label: gtk::Label,
}

impl ActionDialog {
    /// Builds a dialog with a header bar, heading, empty body, and hidden error row.
    pub(super) fn new(heading: &str, affirmative: &str) -> Self {
        let dialog = adw::Dialog::builder()
            .title(heading)
            .content_width(420)
            .build();

        let header = adw::HeaderBar::new();
        header.set_show_start_title_buttons(false);
        header.set_show_end_title_buttons(false);
        let mut mnemonics = MnemonicAllocator::new();
        let cancel_label = t("Cancel");
        let cancel = mnemonic_button(&cancel_label, mnemonics.claim(&cancel_label, Some('C')));
        let preferred = affirmative.chars().next();
        let confirm = mnemonic_button(affirmative, mnemonics.claim(affirmative, preferred));
        confirm.add_css_class("suggested-action");
        header.pack_start(&cancel);
        header.pack_end(&confirm);

        let content = gtk::Box::new(gtk::Orientation::Vertical, 12);
        content.set_margin_start(18);
        content.set_margin_end(18);
        content.set_margin_top(12);
        content.set_margin_bottom(18);

        let heading_label = gtk::Label::builder()
            .label(heading)
            .xalign(0.0)
            .wrap(true)
            .build();
        heading_label.add_css_class("title-3");

        let body = gtk::Box::new(gtk::Orientation::Vertical, 6);
        let error_box = gtk::Box::new(gtk::Orientation::Horizontal, 6);
        error_box.set_visible(false);
        let warning = gtk::Image::from_icon_name("dialog-warning-symbolic");
        warning.set_valign(gtk::Align::Start);
        warning.set_accessible_role(gtk::AccessibleRole::Presentation);
        let error_label = gtk::Label::builder()
            .xalign(0.0)
            .wrap(true)
            .hexpand(true)
            .build();
        error_label.add_css_class("error");
        error_box.append(&warning);
        error_box.append(&error_label);

        content.append(&heading_label);
        content.append(&body);
        content.append(&error_box);

        let toolbar = adw::ToolbarView::new();
        toolbar.add_top_bar(&header);
        toolbar.set_content(Some(&content));
        dialog.set_child(Some(&toolbar));

        let dialog_cancel = dialog.clone();
        cancel.connect_clicked(move |_| {
            dialog_cancel.close();
        });

        Self {
            dialog,
            confirm,
            body,
            error_box,
            error_label,
        }
    }

    /// Appends a widget to the dialog body.
    pub(super) fn add_body(&self, widget: &impl IsA<gtk::Widget>) {
        self.body.append(widget);
    }

    /// Shows an inline error message below the dialog body.
    pub(super) fn set_error(&self, message: &str) {
        self.error_label.set_label(message);
        self.error_box.set_visible(true);
    }

    /// Hides the inline error row after the user edits the input.
    fn clear_error(&self) {
        self.error_label.set_label("");
        self.error_box.set_visible(false);
    }

    /// Presents the dialog modally over `parent`.
    pub(super) fn present(&self, parent: &impl IsA<gtk::Widget>) {
        self.dialog.present(Some(parent));
    }
}

/// Adds a labelled text entry to a dialog and wires its accessible name.
fn add_name_entry(
    dialog: &ActionDialog,
    initial: &str,
    label_text: &str,
    placeholder: &str,
) -> gtk::Entry {
    let label = gtk::Label::with_mnemonic(&mnemonic_label(label_text, Some('T')));
    label.set_xalign(0.0);
    let entry = gtk::Entry::builder()
        .placeholder_text(placeholder)
        .hexpand(true)
        .build();
    if !initial.is_empty() {
        entry.set_text(initial);
    }
    set_accessible_label(&entry, &plain_label(label_text));
    label.set_mnemonic_widget(Some(&entry));
    dialog.add_body(&label);
    dialog.add_body(&entry);
    entry
}

/// Clears inline errors as the entry changes and submits the dialog on Enter.
fn wire_title_entry(action: &Rc<ActionDialog>, entry: &gtk::Entry) {
    let action_changed = Rc::clone(action);
    entry.connect_changed(move |_| action_changed.clear_error());
    let action_enter = Rc::clone(action);
    entry.connect_activate(move |_| action_enter.confirm.emit_clicked());
}

/// Presents a dialog and focuses its primary input on the next idle turn.
///
/// Focusing after presentation ensures the dialog window has mapped before
/// `grab_focus` runs, which is required on GTK4 dialogs.
fn present_with_focus<W: IsA<gtk::Widget> + Clone + 'static>(
    action: &ActionDialog,
    parent: &impl IsA<gtk::Widget>,
    focus: W,
) {
    action.present(parent);
    let _ = glib::idle_add_local_once(move || {
        focus.grab_focus();
    });
}

impl ShellUi {
    /// Reloads notebook, placeholder, sidebar, and controls after a disk mutation failure or undo.
    fn refresh_after_disk_change(&self) {
        let _ = self.reload_notebook_from_disk();
        self.refresh_empty_state();
        self.refresh_sidebar();
        if self.state.borrow().showing_tasks {
            self.refresh_tasks_view();
        }
        self.sync_controls();
        self.rerender_read_if_active();
    }

    pub(super) fn request_new_note(self: &Rc<Self>) {
        let parent = self.new_note_target_base();
        self.request_new_note_in_parent(&parent);
    }

    pub(super) fn request_new_note_in_parent(self: &Rc<Self>, parent: &Path) {
        if self.state.borrow().notebook.is_none() {
            return;
        }
        if !self.flush_pending_changes() {
            return;
        }
        let Some(root) = self.notebook_root() else {
            return;
        };
        let template = self.template_body_for_new_page(&root);
        match create_untitled_note_with_template(
            &root,
            parent,
            Local::now().fixed_offset(),
            template.as_deref(),
        ) {
            Ok(relative) => {
                if self.reload_notebook_from_disk() {
                    let _ = self.open_relative_note_with_mode(&relative, ViewMode::Edit);
                    self.focus_title_entry();
                }
            }
            Err(_) => self.show_toast(&t("Couldn’t create page")),
        }
    }

    pub(super) fn show_page_context_menu(self: &Rc<Self>, row: &gtk::ListBoxRow, page_base: &Path) {
        let menu = gio::Menu::new();
        for (label, action) in PAGE_CONTEXT_MENU_ITEMS {
            menu.append(Some(&menu_label(label)), Some(&format!("page.{action}")));
        }
        let popover = gtk::PopoverMenu::from_model(Some(&menu));
        popover.set_has_arrow(false);
        let group = gio::SimpleActionGroup::new();
        add_page_context_action(
            &group,
            "new-note",
            self,
            page_base,
            Self::request_new_note_in_parent,
        );
        add_page_context_action(
            &group,
            "rename-note",
            self,
            page_base,
            Self::request_rename_page,
        );
        add_page_context_action(
            &group,
            "move-note",
            self,
            page_base,
            Self::request_move_page,
        );
        add_page_context_action(
            &group,
            "properties",
            self,
            page_base,
            Self::request_properties_from_context_menu,
        );
        add_page_context_action(
            &group,
            "delete-note",
            self,
            page_base,
            Self::request_delete_page,
        );

        // GtkPopoverMenu resolves actions from its parent attach widget, not the popover.
        row.insert_action_group("page", Some(&group));
        present_row_popover(row, &popover);
    }

    pub(super) fn request_rename_page(self: &Rc<Self>, page_base: &Path) {
        if self.flush_pending_changes() {
            self.show_rename_page_dialog(page_base);
        }
    }

    pub(super) fn show_rename_page_dialog(self: &Rc<Self>, page_base: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let current_title = current_page_title(&root, page_base);

        let rename_title = t("Rename Page");
        let rename_confirm = t("Rename");
        let name_label = t("Title");
        let name_placeholder = t("Page Title");
        let action = Rc::new(ActionDialog::new(&rename_title, &rename_confirm));
        let entry = add_name_entry(&action, &current_title, &name_label, &name_placeholder);

        wire_title_entry(&action, &entry);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let entry_click = entry.clone();
        let target_base = page_base.to_path_buf();
        action.confirm.connect_clicked(move |_| {
            let new_title = entry_click.text().to_string();
            let ignored = ui
                .state
                .borrow()
                .notebook_settings
                .ignored_folders()
                .to_vec();
            match rename_page_with_ignored(
                &root,
                &target_base,
                &new_title,
                Local::now().fixed_offset(),
                &ignored,
            ) {
                Ok(change) => {
                    action_click.dialog.close();
                    ui.finish_page_change(&change);
                    for error in &change.rewrite_errors {
                        ui.show_toast(&tf(
                            "Couldn’t update links in %1$s",
                            &[&error.note_path.display()],
                        ));
                    }
                }
                Err(error) => action_click.set_error(&inline_message(&error)),
            }
        });

        present_with_focus(&action, &self.window, entry);
    }

    /// Refreshes the notebook after a page rename/move and follows an open page in the subtree.
    fn finish_page_change(&self, change: &PageChange) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let (selected_path, was_showing_tasks, current_mode) = {
            let state = self.state.borrow();
            (
                state.selected_note.clone(),
                state.showing_tasks,
                state.view_mode,
            )
        };
        let mapped_selected = selected_path.as_deref().and_then(|path| {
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
        if let Some(mapped) = mapped_selected {
            let _ = self.open_relative_note_with_mode(&mapped, current_mode);
            if was_showing_tasks && self.tasks_explorer_enabled() {
                self.state.borrow_mut().showing_tasks = true;
                self.content_stack.set_visible_child_name("tasks");
                self.refresh_tasks_view();
                self.sync_controls();
            }
        } else {
            self.refresh_sidebar();
            self.refresh_empty_state();
            self.sync_controls();
            self.rerender_read_if_active();
        }
    }

    pub(super) fn request_move_page(self: &Rc<Self>, page_base: &Path) {
        if self.flush_pending_changes() {
            self.show_move_page_dialog(page_base);
        }
    }

    pub(super) fn show_move_page_dialog(self: &Rc<Self>, page_base: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let notebook = self.state.borrow().notebook.clone();
        let Some(notebook) = notebook else {
            return;
        };
        let current_parent = page_base
            .parent()
            .map_or_else(PathBuf::new, Path::to_path_buf);

        let move_title = t("Move Page");
        let move_confirm = t("Move");
        let action = Rc::new(ActionDialog::new(&move_title, &move_confirm));

        let list = gtk::ListBox::new();
        list.add_css_class("boxed-list");
        list.set_selection_mode(gtk::SelectionMode::Single);
        list.set_activate_on_single_click(false);

        let mut destinations = Vec::new();
        add_destination_row(&list, &t("Notebook Root"), 0, true);
        destinations.push(PathBuf::new());
        for page in &notebook.pages {
            add_page_rows(&list, &root, page, 1, &mut destinations);
        }

        let initial_index = destinations
            .iter()
            .position(|path| path == &current_parent)
            .and_then(|index| i32::try_from(index).ok())
            .unwrap_or(0);
        let initial_row = list.row_at_index(initial_index);
        if let Some(row) = &initial_row {
            list.select_row(Some(row));
        }

        let scrolled = gtk::ScrolledWindow::new();
        scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
        scrolled.set_min_content_height(180);
        scrolled.set_propagate_natural_height(true);
        scrolled.set_child(Some(&list));
        action.add_body(&scrolled);

        let action_enter = Rc::clone(&action);
        list.connect_row_activated(move |_, _| action_enter.confirm.emit_clicked());

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let list_click = list.clone();
        let target_base = page_base.to_path_buf();
        action.confirm.connect_clicked(move |_| {
            let Some(row) = list_click.selected_row() else {
                action_click.set_error(&t("Choose a destination page"));
                return;
            };
            let index = usize::try_from(row.index()).ok();
            let Some(destination) = index.and_then(|index| destinations.get(index).cloned()) else {
                action_click.set_error(&t("Choose a destination page"));
                return;
            };
            let ignored = ui
                .state
                .borrow()
                .notebook_settings
                .ignored_folders()
                .to_vec();
            match move_page_with_ignored(
                &root,
                &target_base,
                &destination,
                Local::now().fixed_offset(),
                &ignored,
            ) {
                Ok(change) => {
                    action_click.dialog.close();
                    ui.finish_page_change(&change);
                    for error in &change.rewrite_errors {
                        ui.show_toast(&tf(
                            "Couldn’t update links in %1$s",
                            &[&error.note_path.display()],
                        ));
                    }
                }
                Err(error) => action_click.set_error(&inline_message(&error)),
            }
        });

        let focus_target: gtk::Widget =
            initial_row.map_or_else(|| list.upcast(), gtk::glib::object::Cast::upcast);
        present_with_focus(&action, &self.window, focus_target);
    }

    pub(super) fn request_delete_page(self: &Rc<Self>, page_base: &Path) {
        if self.flush_pending_changes() {
            self.perform_delete_page(page_base);
        }
    }

    pub(super) fn perform_delete_page(self: &Rc<Self>, page_base: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let selected_in_subtree = {
            let state = self.state.borrow();
            state
                .selected_note
                .as_deref()
                .and_then(|path| path.strip_prefix(&root).ok())
                .and_then(page_base_from_content)
                .is_some_and(|selected_base| page_is_within(&selected_base, page_base))
        };
        match delete_page(&root, page_base) {
            Ok(deleted) => {
                if selected_in_subtree {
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
                self.refresh_after_disk_change();
                self.show_undo_toast(deleted);
            }
            Err(error) => {
                self.refresh_after_disk_change();
                self.show_toast(&toast_message(&error));
            }
        }
    }

    /// Shows the delete toast with an Undo button and a one-shot subtree snapshot.
    ///
    /// The undo button takes the snapshot so repeated activation cannot restore
    /// twice, and dismissal drops the snapshot to release the deleted bytes.
    fn show_undo_toast(self: &Rc<Self>, deleted: DeletedPage) {
        let toast = adw::Toast::new(&t("Page deleted"));
        toast.set_button_label(Some(&t("Undo")));
        let snapshot = Rc::new(RefCell::new(Some(deleted)));

        let ui_undo = Rc::clone(self);
        let snapshot_undo = Rc::clone(&snapshot);
        toast.connect_button_clicked(move |_| {
            let deleted = snapshot_undo.borrow_mut().take();
            if let Some(deleted) = deleted {
                ui_undo.restore_deleted_snapshot(&deleted);
            }
        });
        let snapshot_dismiss = Rc::clone(&snapshot);
        toast.connect_dismissed(move |_| {
            *snapshot_dismiss.borrow_mut() = None;
        });

        self.toast_overlay.add_toast(toast);
    }

    fn restore_deleted_snapshot(self: &Rc<Self>, deleted: &DeletedPage) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        match restore_deleted_page(&root, deleted) {
            Ok(_) => self.refresh_after_disk_change(),
            Err(error) => {
                self.refresh_after_disk_change();
                self.show_toast(&restore_error_message(&error));
            }
        }
    }
}

/// Attaches a popover to a sidebar row, presents it, and unparents it after closing.
///
/// Unparenting is deferred to an idle callback because GTK emits `closed`
/// before the popover finishes activating a selected menu action; destroying
/// the popover synchronously there can drop the action invocation.
fn present_row_popover(row: &gtk::ListBoxRow, popover: &gtk::PopoverMenu) {
    popover.set_parent(row);
    // Unparent after the closed signal finishes so menu action activation can complete.
    let popover_weak = popover.downgrade();
    popover.connect_closed(move |_| {
        let popover_weak = popover_weak.clone();
        glib::idle_add_local_once(move || {
            if let Some(popover) = popover_weak.upgrade() {
                popover.unparent();
            }
        });
    });
    popover.popup();
}

/// Registers a per-popover action that captures its target page base path explicitly.
fn add_page_context_action(
    group: &gio::SimpleActionGroup,
    name: &str,
    ui: &Rc<ShellUi>,
    page_base: &Path,
    action: fn(&Rc<ShellUi>, &Path),
) {
    let action_item = gio::SimpleAction::new(name, None);
    let ui = Rc::clone(ui);
    let page_base = page_base.to_path_buf();
    action_item.connect_activate(move |_, _| action(&ui, &page_base));
    group.add_action(&action_item);
}

/// Appends page destination rows depth-first and pushes matching base paths in row order.
fn add_page_rows(
    list: &gtk::ListBox,
    root: &Path,
    page: &Page,
    depth: usize,
    destinations: &mut Vec<PathBuf>,
) {
    let title = current_page_title(root, &page.base_path);
    add_destination_row(list, &title, depth, false);
    destinations.push(page.base_path.clone());
    for child in &page.subpages {
        add_page_rows(list, root, child, depth + 1, destinations);
    }
}

/// Adds one selectable move-destination row with indentation and icon.
fn add_destination_row(list: &gtk::ListBox, label: &str, depth: usize, is_root: bool) {
    let row = gtk::ListBoxRow::new();
    row.set_activatable(true);
    row.set_selectable(true);
    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
    // Match the sidebar's indentation cap so deep trees remain readable.
    let depth = i32::try_from(depth.min(6)).unwrap_or_default();
    container.set_margin_start(12 + depth * 16);
    container.set_margin_end(12);
    container.set_margin_top(8);
    container.set_margin_bottom(8);
    let icon_name = if is_root {
        "folder-symbolic"
    } else {
        "text-x-generic-symbolic"
    };
    let icon = gtk::Image::from_icon_name(icon_name);
    icon.set_accessible_role(gtk::AccessibleRole::Presentation);
    container.append(&icon);
    let text = gtk::Label::builder()
        .label(label)
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    container.append(&text);
    row.set_child(Some(&container));
    list.append(&row);
}

/// Maps page management errors to inline dialog validation messages.
pub(super) fn inline_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::EmptyTitle => t("Enter a title"),
        NoteManagementError::EmptyName => t("Enter a name"),
        NoteManagementError::AlreadyExists => t("A page with that name already exists"),
        NoteManagementError::SectionNotFound { .. } => t("The selected page no longer exists"),
        NoteManagementError::SameLocation => t("The page is already at that location"),
        NoteManagementError::MoveIntoDescendant => {
            t("Cannot move a page into itself or its subpages")
        }
        NoteManagementError::UnsupportedEntry { .. } => {
            t("This page contains an entry that cannot be managed")
        }
        NoteManagementError::NotFound { .. } => t("The page no longer exists"),
        NoteManagementError::InvalidPath { problem } => page_path_problem_message(problem),
        NoteManagementError::Io { source, .. } => tf("Couldn’t write the page: %1$s", &[source]),
        NoteManagementError::Note(error) => tf("Couldn’t write the page: %1$s", &[error]),
    }
}

/// Maps typed path problems to complete localized page validation messages.
fn page_path_problem_message(problem: &PathProblem) -> String {
    match problem {
        PathProblem::Hidden(_) | PathProblem::HiddenResource(_) => {
            t("A page name cannot contain hidden entries")
        }
        PathProblem::Symlink(_) | PathProblem::PageBundleSymlink(_) => {
            t("A page path cannot contain symbolic links")
        }
        PathProblem::Absolute(_) | PathProblem::InvalidComponent(_) => {
            t("Choose a relative page location")
        }
        PathProblem::NotMarkdown(path) => tf(
            "A page must use the .md extension: %1$s",
            &[&path.display()],
        ),
        _ => t("That page or title cannot be used"),
    }
}

/// Selects a short toast message for page deletion failures.
fn toast_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::NotFound { .. } => t("The page no longer exists"),
        NoteManagementError::UnsupportedEntry { .. } => t("This page cannot be deleted safely"),
        _ => t("Couldn’t delete page"),
    }
}

/// Selects a short toast message for undo restoration failures.
fn restore_error_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::AlreadyExists => t("A page already exists at that path"),
        _ => t("Couldn’t restore page"),
    }
}
