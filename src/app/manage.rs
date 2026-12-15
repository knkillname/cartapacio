//! Note and folder management dialogs and undo flow.
//!
//! Provides the shared [`ActionDialog`] shell for creation, rename, and move
//! prompts, target-aware context menus for sidebar rows, and handlers that
//! route mutations through `cartapacio::notebook` before refreshing the
//! notebook, sidebar, and empty-state placeholders. Deletes keep an exact byte
//! snapshot in the undo toast until its button or dismissal consumes it.

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::note::load_note;
use cartapacio::notebook::{
    DeletedNote, NoteManagementError, Section, create_folder, create_note, delete_note, move_note,
    rename_note, restore_deleted_note,
};

use super::sidebar::SidebarEntry;
use super::{PendingAction, ShellUi, ViewMode, build_note_menu, set_accessible_label};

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
        let cancel = gtk::Button::with_label("Cancel");
        let confirm = gtk::Button::with_label(affirmative);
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
    let label = gtk::Label::builder().label(label_text).xalign(0.0).build();
    let entry = gtk::Entry::builder()
        .placeholder_text(placeholder)
        .hexpand(true)
        .build();
    if !initial.is_empty() {
        entry.set_text(initial);
    }
    set_accessible_label(&entry, label_text);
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
        self.sync_controls();
    }

    pub(super) fn request_new_note(self: &Rc<Self>) {
        let section = self
            .state
            .borrow()
            .selected_section
            .clone()
            .unwrap_or_default();
        self.request_new_note_in_section(section);
    }

    pub(super) fn request_new_note_in_section(self: &Rc<Self>, section: PathBuf) {
        if self.state.borrow().notebook.is_none() {
            return;
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::NewNote(section));
            self.show_unsaved_dialog();
        } else {
            self.show_new_note_dialog(&section);
        }
    }

    pub(super) fn show_new_note_dialog(self: &Rc<Self>, section: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let section = section.to_path_buf();

        let action = Rc::new(ActionDialog::new("New Note", "Create"));
        let entry = add_name_entry(&action, "", "Title", "Title (use / for folders)");

        wire_title_entry(&action, &entry);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let entry_click = entry.clone();
        action.confirm.connect_clicked(move |_| {
            let title = entry_click.text().to_string();
            if title.trim().is_empty() {
                action_click.set_error("Enter a title");
                return;
            }
            match create_note(&root, &section, &title, Local::now().fixed_offset()) {
                Ok(relative) => {
                    action_click.dialog.close();
                    if ui.reload_notebook_from_disk() {
                        let _ = ui.open_relative_note(&relative);
                    }
                }
                Err(error) => action_click.set_error(&inline_message(&error)),
            }
        });

        present_with_focus(&action, &self.window, entry);
    }

    pub(super) fn show_new_folder_dialog(self: &Rc<Self>) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let section = self
            .state
            .borrow()
            .selected_section
            .clone()
            .unwrap_or_default();

        let action = Rc::new(ActionDialog::new("New Folder", "Create"));
        let entry = add_name_entry(&action, "", "Folder Name", "Folder Name");
        wire_title_entry(&action, &entry);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let entry_click = entry.clone();
        action.confirm.connect_clicked(move |_| {
            let name = entry_click.text().to_string();
            if name.trim().is_empty() {
                action_click.set_error("Enter a folder name");
                return;
            }
            match create_folder(&root, &section, &name) {
                Ok(relative) => {
                    action_click.dialog.close();
                    ui.after_folder_created(&relative);
                }
                Err(error) => action_click.set_error(&folder_inline_message(&error)),
            }
        });

        present_with_focus(&action, &self.window, entry);
    }

    /// Refreshes the sidebar, selects the newly created folder row, and shows its placeholder.
    fn after_folder_created(&self, relative: &Path) {
        if !self.reload_notebook_from_disk() {
            return;
        }
        self.refresh_sidebar();
        self.state.borrow_mut().selected_section = Some(relative.to_path_buf());
        let index = self
            .state
            .borrow()
            .sidebar_entries
            .iter()
            .position(|entry| matches!(entry, SidebarEntry::Section(path) if path == relative));
        if let Some(row) = index
            .and_then(|index| i32::try_from(index).ok())
            .and_then(|index| self.sidebar_list.row_at_index(index))
        {
            self.sidebar_list.select_row(Some(&row));
        }
        self.show_folder_content(relative);
        self.sync_controls();
    }

    pub(super) fn show_note_context_menu(self: &Rc<Self>, row: &gtk::ListBoxRow, path: &Path) {
        let menu = build_note_menu("note.");
        let popover = gtk::PopoverMenu::from_model(Some(&menu));
        popover.set_has_arrow(false);
        let group = gio::SimpleActionGroup::new();
        add_note_context_action(&group, "rename-note", self, path, Self::request_rename_note);
        add_note_context_action(&group, "move-note", self, path, Self::request_move_note);
        add_note_context_action(&group, "delete-note", self, path, Self::request_delete_note);

        // GtkPopoverMenu resolves actions from its parent attach widget, not the popover.
        row.insert_action_group("note", Some(&group));
        present_row_popover(row, &popover);
    }

    pub(super) fn show_folder_context_menu(self: &Rc<Self>, row: &gtk::ListBoxRow, section: &Path) {
        let menu = gio::Menu::new();
        menu.append(Some("_New Note in Folder…"), Some("folder.new-note"));
        let popover = gtk::PopoverMenu::from_model(Some(&menu));
        popover.set_has_arrow(false);
        let group = gio::SimpleActionGroup::new();
        add_note_context_action(
            &group,
            "new-note",
            self,
            section,
            Self::request_new_note_in_section,
        );
        row.insert_action_group("folder", Some(&group));
        present_row_popover(row, &popover);
    }

    pub(super) fn request_rename_note(self: &Rc<Self>, path: PathBuf) {
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::RenameNote(path));
            self.show_unsaved_dialog();
        } else {
            self.show_rename_note_dialog(&path);
        }
    }

    pub(super) fn show_rename_note_dialog(self: &Rc<Self>, path: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let Some(relative) = path.strip_prefix(&root).ok().map(Path::to_path_buf) else {
            self.show_toast("Couldn't rename note");
            return;
        };
        let current_title = load_note(path).map_or_else(
            |_| {
                path.file_stem()
                    .map_or_else(String::new, |stem| stem.to_string_lossy().into_owned())
            },
            |note| note.title,
        );

        let action = Rc::new(ActionDialog::new("Rename Note", "Rename"));
        let entry = add_name_entry(&action, &current_title, "Title", "Note Title");

        wire_title_entry(&action, &entry);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let entry_click = entry.clone();
        let target_path = path.to_path_buf();
        action.confirm.connect_clicked(move |_| {
            let new_title = entry_click.text().to_string();
            if new_title.trim().is_empty() {
                action_click.set_error("Enter a title");
                return;
            }
            let was_open =
                ui.state.borrow().selected_note.as_deref() == Some(target_path.as_path());
            match rename_note(&root, &relative, &new_title, Local::now().fixed_offset()) {
                Ok(change) => {
                    action_click.dialog.close();
                    ui.finish_note_change(&change.new_path, was_open);
                    for error in &change.rewrite_errors {
                        ui.show_toast(&format!(
                            "Couldn't update links in {}",
                            error.note_path.display()
                        ));
                    }
                }
                Err(error) => action_click.set_error(&inline_message(&error)),
            }
        });

        present_with_focus(&action, &self.window, entry);
    }

    /// Refreshes the notebook after rename or move, reopening the note only if it was open.
    ///
    /// Acting on a non-open note keeps the current editor content and selection.
    fn finish_note_change(&self, new_relative: &Path, was_open: bool) {
        if !self.reload_notebook_from_disk() {
            return;
        }
        if was_open {
            let _ = self.open_relative_note(new_relative);
        } else {
            self.refresh_sidebar();
            self.sync_controls();
        }
    }

    pub(super) fn request_move_note(self: &Rc<Self>, path: PathBuf) {
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::MoveNote(path));
            self.show_unsaved_dialog();
        } else {
            self.show_move_note_dialog(&path);
        }
    }

    pub(super) fn show_move_note_dialog(self: &Rc<Self>, path: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let Some(relative) = path.strip_prefix(&root).ok().map(Path::to_path_buf) else {
            self.show_toast("Couldn't move note");
            return;
        };
        let notebook = self.state.borrow().notebook.clone();
        let Some(notebook) = notebook else {
            return;
        };
        let current_parent = relative
            .parent()
            .map_or_else(PathBuf::new, Path::to_path_buf);

        let action = Rc::new(ActionDialog::new("Move Note", "Move"));

        let list = gtk::ListBox::new();
        list.add_css_class("boxed-list");
        list.set_selection_mode(gtk::SelectionMode::Single);
        list.set_activate_on_single_click(false);

        let mut folders = Vec::new();
        add_folder_row(&list, "Notebook Root", 0);
        folders.push(PathBuf::new());
        for section in &notebook.sections {
            add_section_rows(&list, section, 1, &mut folders);
        }

        let initial_index: i32 =
            i32::from(current_parent.as_os_str().is_empty() && folders.len() > 1);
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
        let target_path = path.to_path_buf();
        action.confirm.connect_clicked(move |_| {
            let Some(row) = list_click.selected_row() else {
                action_click.set_error("Choose a folder");
                return;
            };
            let index = usize::try_from(row.index()).ok();
            let Some(destination) = index.and_then(|index| folders.get(index).cloned()) else {
                action_click.set_error("Choose a folder");
                return;
            };
            let was_open =
                ui.state.borrow().selected_note.as_deref() == Some(target_path.as_path());
            match move_note(&root, &relative, &destination, Local::now().fixed_offset()) {
                Ok(change) => {
                    action_click.dialog.close();
                    ui.finish_note_change(&change.new_path, was_open);
                    for error in &change.rewrite_errors {
                        ui.show_toast(&format!(
                            "Couldn't update links in {}",
                            error.note_path.display()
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

    pub(super) fn request_delete_note(self: &Rc<Self>, path: PathBuf) {
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::DeleteNote(path));
            self.show_unsaved_dialog();
        } else {
            self.perform_delete_note(&path);
        }
    }

    pub(super) fn perform_delete_note(self: &Rc<Self>, path: &Path) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let Some(relative) = path.strip_prefix(&root).ok().map(Path::to_path_buf) else {
            self.show_toast("Couldn't delete note");
            return;
        };
        let was_open = self.state.borrow().selected_note.as_deref() == Some(path);
        match delete_note(&root, &relative) {
            Ok(deleted) => {
                if was_open {
                    {
                        let mut state = self.state.borrow_mut();
                        state.selected_note = None;
                        state.note = None;
                        state.modified = false;
                        state.view_mode = ViewMode::Editor;
                        state.selected_section = None;
                        state.pending_action = None;
                    }
                    self.clear_editor();
                    self.note_title_label.set_label("");
                    self.editor_stack.set_visible_child_name("editor");
                }
                self.refresh_after_disk_change();
                self.show_undo_toast(deleted);
            }
            Err(error) => {
                self.refresh_after_disk_change();
                self.show_toast(toast_message(&error));
            }
        }
    }

    /// Shows the delete toast with an Undo button and a one-shot snapshot.
    ///
    /// The undo button takes the snapshot so repeated activation cannot restore
    /// twice, and dismissal drops the snapshot to release the deleted bytes.
    fn show_undo_toast(self: &Rc<Self>, deleted: DeletedNote) {
        let toast = adw::Toast::new("Note deleted");
        toast.set_button_label(Some("Undo"));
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

    fn restore_deleted_snapshot(self: &Rc<Self>, deleted: &DeletedNote) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        match restore_deleted_note(&root, deleted) {
            Ok(_) => self.refresh_after_disk_change(),
            Err(error) => {
                self.refresh_after_disk_change();
                self.show_toast(restore_error_message(&error));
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

/// Registers a per-popover action that captures its target path explicitly.
fn add_note_context_action(
    group: &gio::SimpleActionGroup,
    name: &str,
    ui: &Rc<ShellUi>,
    path: &Path,
    action: fn(&Rc<ShellUi>, PathBuf),
) {
    let action_item = gio::SimpleAction::new(name, None);
    let ui = Rc::clone(ui);
    let path = path.to_path_buf();
    action_item.connect_activate(move |_, _| action(&ui, path.clone()));
    group.add_action(&action_item);
}

/// Appends folder rows depth-first and pushes matching relative paths in row order.
fn add_section_rows(
    list: &gtk::ListBox,
    section: &Section,
    depth: usize,
    folders: &mut Vec<PathBuf>,
) {
    add_folder_row(list, &section.name, depth);
    folders.push(section.relative_path.clone());
    for child in &section.sections {
        add_section_rows(list, child, depth + 1, folders);
    }
}

/// Adds one selectable folder destination row with indentation and decorative icon.
fn add_folder_row(list: &gtk::ListBox, label: &str, depth: usize) {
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
    let icon = gtk::Image::from_icon_name("folder-symbolic");
    icon.set_accessible_role(gtk::AccessibleRole::Presentation);
    container.append(&icon);
    let text = gtk::Label::builder()
        .label(label)
        .xalign(0.0)
        .hexpand(true)
        .build();
    container.append(&text);
    row.set_child(Some(&container));
    list.append(&row);
}

/// Maps folder creation errors to user-facing inline messages.
fn folder_inline_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::EmptyName => "Enter a folder name".to_owned(),
        NoteManagementError::AlreadyExists => "A folder with that name already exists".to_owned(),
        _ => inline_message(error),
    }
}

/// Maps note management errors to inline dialog validation messages.
fn inline_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::EmptyTitle => "Enter a title".to_owned(),
        NoteManagementError::EmptyName => "Enter a name".to_owned(),
        NoteManagementError::AlreadyExists => "A note with that name already exists".to_owned(),
        NoteManagementError::SectionNotFound { .. } => {
            "The selected folder no longer exists".to_owned()
        }
        NoteManagementError::SameLocation => "The note is already in that folder".to_owned(),
        NoteManagementError::NotFound { .. } => "The note no longer exists".to_owned(),
        NoteManagementError::InvalidPath { .. } => "That folder or title cannot be used".to_owned(),
        NoteManagementError::Io { source, .. } => format!("Couldn't write the note: {source}"),
        NoteManagementError::Note(error) => format!("Couldn't write the note: {error}"),
    }
}

/// Selects a short toast message for note deletion failures.
const fn toast_message(error: &NoteManagementError) -> &'static str {
    match error {
        NoteManagementError::NotFound { .. } => "The note no longer exists",
        _ => "Couldn't delete note",
    }
}

/// Selects a short toast message for undo restoration failures.
const fn restore_error_message(error: &NoteManagementError) -> &'static str {
    match error {
        NoteManagementError::AlreadyExists => "A note already exists at that path",
        _ => "Couldn't restore note",
    }
}
