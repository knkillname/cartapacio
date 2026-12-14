use std::rc::Rc;

use adw::prelude::*;
use chrono::{Local, NaiveDate};
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::journal::open_journal_note;

use super::manage::ActionDialog;
use super::{PendingAction, ShellUi, set_accessible_label};

fn calendar_date(calendar: &gtk::Calendar) -> Option<NaiveDate> {
    let selected = calendar.date();
    let month = u32::try_from(selected.month()).ok()?;
    let day = u32::try_from(selected.day_of_month()).ok()?;
    NaiveDate::from_ymd_opt(selected.year(), month, day)
}

impl ShellUi {
    pub(super) fn request_today_journal(self: &Rc<Self>) {
        if self.state.borrow().notebook.is_none() {
            self.show_toast("Open a notebook first");
            return;
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::TodayJournal);
            self.show_unsaved_dialog();
        } else {
            self.perform_today_journal();
        }
    }

    pub(super) fn perform_today_journal(self: &Rc<Self>) {
        self.open_journal_for_date(Local::now().date_naive());
    }

    pub(super) fn request_journal_date(self: &Rc<Self>) {
        if self.state.borrow().notebook.is_none() {
            self.show_toast("Open a notebook first");
            return;
        }
        if self.state.borrow().modified {
            self.state.borrow_mut().pending_action = Some(PendingAction::JournalDate);
            self.show_unsaved_dialog();
        } else {
            self.show_journal_date_dialog();
        }
    }

    pub(super) fn show_journal_date_dialog(self: &Rc<Self>) {
        let action = Rc::new(ActionDialog::new("Journal for Date", "Open"));
        let calendar = gtk::Calendar::new();
        set_accessible_label(&calendar, "Journal Date");
        if let Ok(today) = glib::DateTime::now_local() {
            calendar.set_date(&today);
        }
        action.add_body(&calendar);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let calendar_click = calendar.clone();
        action.confirm.connect_clicked(move |_| {
            let Some(date) = calendar_date(&calendar_click) else {
                action_click.set_error("Choose a valid date");
                return;
            };
            action_click.dialog.close();
            ui.open_journal_for_date(date);
        });

        let keys = gtk::EventControllerKey::new();
        let action_keys = Rc::clone(&action);
        keys.connect_key_pressed(move |_, key, _, _| {
            if matches!(key, gtk::gdk::Key::Return | gtk::gdk::Key::KP_Enter) {
                action_keys.confirm.emit_clicked();
                glib::Propagation::Stop
            } else {
                glib::Propagation::Proceed
            }
        });
        calendar.add_controller(keys);

        action.present(&self.window);
        let _ = glib::idle_add_local_once(move || {
            calendar.grab_focus();
        });
    }

    fn open_journal_for_date(self: &Rc<Self>, date: NaiveDate) {
        let Some(root) = self.notebook_root() else {
            self.show_toast("Couldn't open journal");
            return;
        };
        match open_journal_note(&root, date, Local::now().fixed_offset()) {
            Ok(journal) => {
                if !self.reload_notebook_from_disk() {
                    return;
                }
                let _ = self.open_relative_note(&journal.relative_path);
            }
            Err(_) => self.show_toast("Couldn't open journal"),
        }
    }
}
