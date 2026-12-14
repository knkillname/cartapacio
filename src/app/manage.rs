use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::notebook::{
    DeletedNote, NoteManagementError, Section, create_note, delete_note, move_note, rename_note,
    restore_deleted_note,
};

use super::{PendingAction, ShellUi, ViewMode, set_accessible_label};

pub(super) struct ActionDialog {
    pub(super) dialog: adw::Dialog,
    pub(super) confirm: gtk::Button,
    body: gtk::Box,
    error_box: gtk::Box,
    error_label: gtk::Label,
}

impl ActionDialog {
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

    pub(super) fn add_body(&self, widget: &impl IsA<gtk::Widget>) {
        self.body.append(widget);
    }

    pub(super) fn set_error(&self, message: &str) {
        self.error_label.set_label(message);
        self.error_box.set_visible(true);
    }

    fn clear_error(&self) {
        self.error_label.set_label("");
        self.error_box.set_visible(false);
    }

    pub(super) fn present(&self, parent: &impl IsA<gtk::Widget>) {
        self.dialog.present(Some(parent));
    }
}

fn add_title_entry(dialog: &ActionDialog, initial: &str) -> gtk::Entry {
    let label = gtk::Label::builder().label("Title").xalign(0.0).build();
    let entry = gtk::Entry::builder()
        .placeholder_text("Note Title")
        .hexpand(true)
        .build();
    if !initial.is_empty() {
        entry.set_text(initial);
    }
    set_accessible_label(&entry, "Title");
    dialog.add_body(&label);
    dialog.add_body(&entry);
    entry
}

fn wire_title_entry(action: &Rc<ActionDialog>, entry: &gtk::Entry) {
    let action_changed = Rc::clone(action);
    entry.connect_changed(move |_| action_changed.clear_error());
    let action_enter = Rc::clone(action);
    entry.connect_activate(move |_| action_enter.confirm.emit_clicked());
}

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
    fn refresh_after_disk_change(&self) {
        let _ = self.reload_notebook_from_disk();
        self.refresh_empty_state();
        self.refresh_sidebar();
        self.sync_controls();
    }

    pub(super) fn request_new_note(self: &Rc<Self>) {
        if self.state.borrow().notebook.is_none() {
            return;
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::NewNote);
            self.show_unsaved_dialog();
        } else {
            self.show_new_note_dialog();
        }
    }

    pub(super) fn show_new_note_dialog(self: &Rc<Self>) {
        let Some(root) = self.notebook_root() else {
            return;
        };
        let section = self
            .state
            .borrow()
            .selected_section
            .clone()
            .unwrap_or_default();

        let action = Rc::new(ActionDialog::new("New Note", "Create"));
        let entry = add_title_entry(&action, "");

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

    pub(super) fn request_rename_note(self: &Rc<Self>) {
        let Some(path) = self.state.borrow().selected_note.clone() else {
            return;
        };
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
        let current_title = self
            .state
            .borrow()
            .note
            .as_ref()
            .map_or_else(String::new, |note| note.title.clone());

        let action = Rc::new(ActionDialog::new("Rename Note", "Rename"));
        let entry = add_title_entry(&action, &current_title);

        wire_title_entry(&action, &entry);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let entry_click = entry.clone();
        action.confirm.connect_clicked(move |_| {
            let new_title = entry_click.text().to_string();
            if new_title.trim().is_empty() {
                action_click.set_error("Enter a title");
                return;
            }
            match rename_note(&root, &relative, &new_title, Local::now().fixed_offset()) {
                Ok(change) => {
                    action_click.dialog.close();
                    if ui.reload_notebook_from_disk() {
                        let _ = ui.open_relative_note(&change.new_path);
                    }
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

    pub(super) fn request_move_note(self: &Rc<Self>) {
        let Some(path) = self.state.borrow().selected_note.clone() else {
            return;
        };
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
            match move_note(&root, &relative, &destination, Local::now().fixed_offset()) {
                Ok(change) => {
                    action_click.dialog.close();
                    if ui.reload_notebook_from_disk() {
                        let _ = ui.open_relative_note(&change.new_path);
                    }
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

    pub(super) fn request_delete_note(self: &Rc<Self>) {
        let Some(path) = self.state.borrow().selected_note.clone() else {
            return;
        };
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

fn add_folder_row(list: &gtk::ListBox, label: &str, depth: usize) {
    let row = gtk::ListBoxRow::new();
    row.set_activatable(true);
    row.set_selectable(true);
    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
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

fn inline_message(error: &NoteManagementError) -> String {
    match error {
        NoteManagementError::EmptyTitle => "Enter a title".to_owned(),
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

const fn toast_message(error: &NoteManagementError) -> &'static str {
    match error {
        NoteManagementError::NotFound { .. } => "The note no longer exists",
        _ => "Couldn't delete note",
    }
}

const fn restore_error_message(error: &NoteManagementError) -> &'static str {
    match error {
        NoteManagementError::AlreadyExists => "A note already exists at that path",
        _ => "Couldn't restore note",
    }
}
