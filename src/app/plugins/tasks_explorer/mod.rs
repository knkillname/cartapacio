//! Pending-tasks list view, GTK list-item factory, and task completion flow.
//!
//! The list uses a `GtkListView` with a `SignalListItemFactory`; recycled rows
//! store their currently bound [`PendingTask`] in `task_row_cells`, keyed by
//! the checkbox widget's memory address. Checking a box consumes that cell
//! before writing to disk so failed completions can restore the row state,
//! and a reload is scheduled through an idle callback to avoid mutating the
//! list model from inside its own `toggled` signal.

use std::cell::RefCell;
use std::rc::{Rc, Weak};

use adw::prelude::*;
use chrono::Local;
use gtk::gio;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::{t, tf};
use cartapacio::notebook::Notebook;
use cartapacio::notebook::tasks::{PendingTask, collect_pending_tasks, complete_task};
use cartapacio::plugins::TASKS_EXPLORER_ID;

use crate::app::{ShellUi, SyncingToggle, TaskRowCells};

/// Reports whether the Tasks view should be left after plugin state changes.
pub(in crate::app) const fn should_hide_tasks_view(
    showing_tasks: bool,
    tasks_enabled: bool,
) -> bool {
    showing_tasks && !tasks_enabled
}

/// Reports whether the header Tasks toggle should be exposed.
pub(in crate::app) const fn tasks_toggle_available(
    has_notebook: bool,
    tasks_enabled: bool,
) -> bool {
    has_notebook && tasks_enabled
}

/// Stack and list widgets for the pending-tasks view.
pub(in crate::app) struct TasksWidgets {
    /// Switches between the empty placeholder and the list of tasks.
    pub(in crate::app) stack: gtk::Stack,
    /// Virtualized list of pending task rows.
    pub(in crate::app) list_view: gtk::ListView,
}

/// Builds the tasks page widgets with an empty placeholder and single-click list.
pub(in crate::app) fn build_tasks_page() -> TasksWidgets {
    let stack = gtk::Stack::new();
    stack.set_hexpand(true);
    stack.set_vexpand(true);

    let empty_page = adw::StatusPage::new();
    empty_page.set_icon_name(Some("checkbox-symbolic"));
    empty_page.set_title(&t("No Pending Tasks"));
    empty_page.set_description(Some(&t("Add tasks to pages with - [ ]")));

    let list_view = gtk::ListView::new(
        None::<gtk::SingleSelection>,
        None::<gtk::SignalListItemFactory>,
    );
    list_view.set_single_click_activate(true);
    list_view.set_hexpand(true);
    list_view.set_vexpand(true);

    let scrolled = gtk::ScrolledWindow::new();
    scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    scrolled.set_hexpand(true);
    scrolled.set_vexpand(true);
    scrolled.set_child(Some(&list_view));

    stack.add_named(&empty_page, Some("empty"));
    stack.add_named(&scrolled, Some("list"));
    stack.set_visible_child_name("empty");

    TasksWidgets { stack, list_view }
}

/// Connects the task list factory, row activation, and tasks toggle.
pub(in crate::app) fn connect_tasks_ui(ui: &Rc<ShellUi>) {
    setup_factory(ui);

    let ui_activate = Rc::clone(ui);
    ui.tasks_list_view.connect_activate(move |_, position| {
        ui_activate.activate_task_at(position);
    });

    let ui_toggle = Rc::clone(ui);
    ui.tasks_toggle
        .connect_toggled(move |button| ui_toggle.on_tasks_toggled(button.is_active()));
}

/// Installs the list-item factory that builds and binds recycled task rows.
fn setup_factory(ui: &Rc<ShellUi>) {
    let factory = gtk::SignalListItemFactory::new();
    let cells_setup = Rc::clone(&ui.task_row_cells);
    let ui_setup = Rc::downgrade(ui);
    factory.connect_setup(move |_, object| {
        let Some(list_item) = object.downcast_ref::<gtk::ListItem>() else {
            return;
        };
        let row = build_task_row(&cells_setup, &ui_setup);
        list_item.set_child(Some(&row));
    });

    let cells_bind = Rc::clone(&ui.task_row_cells);
    factory.connect_bind(move |_, object| {
        let Some(list_item) = object.downcast_ref::<gtk::ListItem>() else {
            return;
        };
        bind_task_row(list_item, &cells_bind);
    });

    ui.tasks_list_view.set_factory(Some(&factory));
}

/// Builds a reusable task row and registers its checkbox's task cell.
///
/// The checkbox handler takes the bound task before attempting completion; if
/// completion fails it restores the checkbox and task cell so another click
/// can retry.
fn build_task_row(cells: &TaskRowCells, ui: &Weak<ShellUi>) -> gtk::Box {
    let row = gtk::Box::new(gtk::Orientation::Horizontal, 12);
    row.set_margin_start(12);
    row.set_margin_end(12);
    row.set_margin_top(8);
    row.set_margin_bottom(8);

    let checkbox = gtk::CheckButton::new();
    checkbox.set_valign(gtk::Align::Center);
    let cell = Rc::new(RefCell::new(None::<PendingTask>));
    // Key by widget address because GtkListView recycles rows instead of
    // assigning stable positions; bind_task_row refreshes the same key.
    cells
        .borrow_mut()
        .insert(checkbox.as_ptr().addr(), Rc::clone(&cell));

    let ui_toggle = Weak::clone(ui);
    checkbox.connect_toggled(move |button| {
        if !button.is_active() {
            return;
        }
        let Some(ui) = ui_toggle.upgrade() else {
            return;
        };
        let task = cell.borrow_mut().take();
        let Some(task) = task else {
            return;
        };
        if !ui.complete_task_from_view(&task) {
            button.set_active(false);
            *cell.borrow_mut() = Some(task);
        }
    });

    let text_box = gtk::Box::new(gtk::Orientation::Vertical, 2);
    text_box.set_valign(gtk::Align::Center);
    text_box.set_hexpand(true);

    let task_label = gtk::Label::builder()
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    let note_label = gtk::Label::builder()
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    note_label.add_css_class("caption");
    note_label.add_css_class("dim-label");
    text_box.append(&task_label);
    text_box.append(&note_label);

    row.append(&checkbox);
    row.append(&text_box);
    row
}

/// Binds a pending task to a recycled row widget and sets its accessible checkbox name.
///
/// The checkbox is cleared while its cell is empty so programmatic reset does
/// not trigger completion of the previous task; the label announces the task
/// text and completion effect for screen-reader users.
fn bind_task_row(list_item: &gtk::ListItem, cells: &TaskRowCells) {
    let Some(item) = list_item.item() else {
        return;
    };
    let Ok(boxed) = item.downcast::<glib::BoxedAnyObject>() else {
        return;
    };
    let task = boxed.borrow::<PendingTask>().clone();
    let Some(child) = list_item.child() else {
        return;
    };
    let Ok(row) = child.downcast::<gtk::Box>() else {
        return;
    };
    let Some(checkbox_widget) = row.first_child() else {
        return;
    };
    let Ok(checkbox) = checkbox_widget.downcast::<gtk::CheckButton>() else {
        return;
    };
    let Some(text_widget) = checkbox.next_sibling() else {
        return;
    };
    let Ok(text_box) = text_widget.downcast::<gtk::Box>() else {
        return;
    };
    let Some(task_widget) = text_box.first_child() else {
        return;
    };
    let Some(note_widget) = task_widget.next_sibling() else {
        return;
    };
    let Ok(task_label) = task_widget.downcast::<gtk::Label>() else {
        return;
    };
    let Ok(note_label) = note_widget.downcast::<gtk::Label>() else {
        return;
    };

    let key = checkbox.as_ptr().addr();
    if let Some(cell) = cells.borrow().get(&key) {
        *cell.borrow_mut() = None;
    }
    checkbox.set_active(false);
    let accessible = tf("Mark \"%1$s\" as done", &[&task.text]);
    checkbox.update_property(&[gtk::accessible::Property::Label(&accessible)]);
    task_label.set_label(&task.text);
    note_label.set_label(&task.note_title);
    if let Some(cell) = cells.borrow().get(&key) {
        *cell.borrow_mut() = Some(task);
    }
}

impl ShellUi {
    /// Reports whether the tasks explorer shell plugin is active.
    pub(in crate::app) fn tasks_explorer_enabled(&self) -> bool {
        self.state.borrow().plugins.is_active(TASKS_EXPLORER_ID)
    }

    /// Applies shell plugin preference changes immediately to the tasks UI.
    pub(in crate::app) fn apply_tasks_plugin_state(&self) {
        let (showing_tasks, tasks_enabled) = {
            let state = self.state.borrow();
            (
                state.showing_tasks,
                state.plugins.is_active(TASKS_EXPLORER_ID),
            )
        };
        if should_hide_tasks_view(showing_tasks, tasks_enabled) {
            self.hide_tasks_view();
        }
    }

    /// Handles user activation of the tasks toggle after flushing pending edits.
    fn on_tasks_toggled(self: &Rc<Self>, active: bool) {
        if self.state.borrow().transient.syncing_toggle == Some(SyncingToggle::Tasks) {
            return;
        }
        if active {
            if !self.tasks_explorer_enabled() {
                self.set_tasks_toggle_active(false);
                return;
            }
            if !self.flush_pending_changes() {
                self.set_tasks_toggle_active(false);
                return;
            }
            self.show_tasks_view();
        } else {
            self.hide_tasks_view();
        }
    }

    /// Reloads the notebook, collects pending tasks, and shows the tasks view.
    ///
    /// Disk reload ensures external edits are reflected before collection; if
    /// reloading fails the toggle is reset and the previous content remains.
    pub(in crate::app) fn show_tasks_view(self: &Rc<Self>) {
        if !self.tasks_explorer_enabled() {
            self.set_tasks_toggle_active(false);
            self.sync_controls();
            return;
        }
        if !self.reload_notebook_from_disk() {
            self.set_tasks_toggle_active(false);
            self.sync_controls();
            return;
        }
        self.refresh_sidebar();
        self.state.borrow_mut().showing_tasks = true;
        self.set_tasks_toggle_active(true);
        self.content_stack.set_visible_child_name("tasks");
        self.refresh_tasks_view();
        self.sync_controls();
    }

    /// Leaves the tasks view and restores the current note or placeholder page.
    pub(in crate::app) fn hide_tasks_view(&self) {
        {
            let mut state = self.state.borrow_mut();
            state.showing_tasks = false;
            state.pending_tasks.clear();
        }
        self.set_tasks_toggle_active(false);
        self.show_current_note_page();
        self.sync_controls();
    }

    /// Shows the content page matching the current notebook, selection, and note load state.
    pub(in crate::app) fn show_current_note_page(&self) {
        let (has_notebook, has_notes, selected, has_note) = {
            let state = self.state.borrow();
            (
                state.notebook.is_some(),
                state.notebook.as_ref().is_some_and(Notebook::has_pages),
                state.selected_note.is_some(),
                state.note.is_some(),
            )
        };
        let view_mode = self.state.borrow().view_mode;
        if selected && has_note && view_mode == super::super::ViewMode::Resources {
            self.refresh_resources_view();
        }
        let page = if selected {
            if has_note && view_mode == super::super::ViewMode::Resources {
                "resources"
            } else if has_note {
                "note"
            } else {
                "note-error"
            }
        } else if has_notebook {
            if has_notes {
                "selection"
            } else {
                "empty-notebook"
            }
        } else {
            "no-notebook"
        };
        self.content_stack.set_visible_child_name(page);
    }

    /// Replaces the tasks list model from the notebook's current pending tasks.
    ///
    /// Skipped unreadable notes are surfaced as a toast naming the first one.
    pub(in crate::app) fn refresh_tasks_view(&self) {
        let notebook = self.state.borrow().notebook.clone();
        let Some(notebook) = notebook else {
            self.state.borrow_mut().pending_tasks.clear();
            self.tasks_stack.set_visible_child_name("empty");
            return;
        };
        let collection = collect_pending_tasks(&notebook);
        let store = gio::ListStore::new::<glib::BoxedAnyObject>();
        for task in &collection.tasks {
            store.append(&glib::BoxedAnyObject::new(task.clone()));
        }
        let selection = gtk::SingleSelection::new(Some(store));
        selection.set_autoselect(false);
        selection.set_can_unselect(true);
        self.tasks_list_view.set_model(Some(&selection));

        let empty = collection.tasks.is_empty();
        self.state.borrow_mut().pending_tasks = collection.tasks;
        let page = if empty { "empty" } else { "list" };
        self.tasks_stack.set_visible_child_name(page);
        if let Some(skipped) = collection.skipped_notes.first() {
            self.show_toast(&tf("Couldn’t read tasks from %1$s", &[&skipped.display()]));
        }
    }

    /// Opens the source note for a task row, or returns to it when it is already open.
    fn activate_task_at(self: &Rc<Self>, position: u32) {
        if !self.tasks_explorer_enabled() {
            return;
        }
        let index = usize::try_from(position).ok();
        let task = index.and_then(|index| self.state.borrow().pending_tasks.get(index).cloned());
        let Some(task) = task else {
            return;
        };
        let Some(root) = self.notebook_root() else {
            return;
        };
        let path = root.join(task.note_relative_path);
        if self.state.borrow().selected_note.as_deref() == Some(path.as_path()) {
            self.hide_tasks_view();
        } else {
            self.request_open_note(&path);
        }
    }

    /// Writes the task marker completion to disk, reports failure, and schedules a refresh.
    fn complete_task_from_view(self: &Rc<Self>, task: &PendingTask) -> bool {
        if !self.tasks_explorer_enabled() {
            return false;
        }
        let Some(root) = self.notebook_root() else {
            return false;
        };
        let completed = complete_task(
            &root,
            &task.note_relative_path,
            task.marker_range.clone(),
            Local::now().fixed_offset(),
        )
        .is_ok();
        if !completed {
            self.show_toast(&t("Couldn’t complete task"));
        }
        self.schedule_tasks_refresh();
        completed
    }

    /// Refreshes the task list on the next idle turn if the tasks view is still active.
    ///
    /// Deferring avoids replacing the list model while a checkbox `toggled`
    /// handler from that same model is still on the stack.
    fn schedule_tasks_refresh(self: &Rc<Self>) {
        let ui = Rc::clone(self);
        let _ = glib::idle_add_local_once(move || {
            if ui.state.borrow().showing_tasks {
                ui.refresh_tasks_view();
            }
        });
    }
}
