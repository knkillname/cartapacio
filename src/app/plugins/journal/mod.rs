//! Journal plugin GTK integration: actions, date dialog, and sidebar calendar.
//!
//! Today’s journal, the chosen-date dialog, and the sidebar calendar all share
//! the same open-or-create flow. Entry points and the calendar are gated by the
//! resolved `journal` shell plugin state, and calendar day marks refresh after
//! creation, month navigation, and notebook reloads.

pub(in crate::app) mod calendar;
#[cfg(test)]
mod tests;

use std::rc::Rc;

use adw::prelude::*;
use chrono::{Local, NaiveDate};
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::i18n::t;
use cartapacio::notebook::journal::{journal_relative_path_in, open_journal_note_with};
use cartapacio::plugins::JOURNAL_ID;

use crate::app::manage::ActionDialog;
use crate::app::widgets::build_main_menu_model;
use crate::app::{
    ShellUi, SidebarView, SyncingToggle, ViewMode, current_local_month, is_regular_file,
    set_accessible_label,
};

use self::calendar::shift_month;

/// Reports whether the sidebar journal calendar toggle should be exposed.
pub(in crate::app) const fn journal_toggle_available(
    has_notebook: bool,
    journal_enabled: bool,
) -> bool {
    has_notebook && journal_enabled
}

/// Resolves the sidebar view after plugin availability and notebook state changes.
pub(in crate::app) const fn effective_sidebar_view(
    requested: SidebarView,
    has_notebook: bool,
    journal_enabled: bool,
) -> SidebarView {
    if journal_toggle_available(has_notebook, journal_enabled)
        && matches!(requested, SidebarView::Journal)
    {
        SidebarView::Journal
    } else {
        SidebarView::Tree
    }
}

/// Converts the selected GTK calendar date into a valid calendar date.
fn calendar_date(calendar: &gtk::Calendar) -> Option<NaiveDate> {
    let selected = calendar.date();
    let month = u32::try_from(selected.month()).ok()?;
    let day = u32::try_from(selected.day_of_month()).ok()?;
    NaiveDate::from_ymd_opt(selected.year(), month, day)
}

/// Connects sidebar journal toggle, month navigation, and calendar controls.
pub(in crate::app) fn connect_journal_ui(ui: &Rc<ShellUi>) {
    let ui_toggle = Rc::clone(ui);
    ui.journal_toggle
        .connect_toggled(move |button| ui_toggle.on_journal_toggled(button.is_active()));

    let ui_previous = Rc::clone(ui);
    ui.journal_calendar
        .previous
        .connect_clicked(move |_| ui_previous.shift_journal_calendar_month(false));

    let ui_next = Rc::clone(ui);
    ui.journal_calendar
        .next
        .connect_clicked(move |_| ui_next.shift_journal_calendar_month(true));
}

impl ShellUi {
    /// Reports whether the journal shell plugin is active.
    pub(in crate::app) fn journal_plugin_enabled(&self) -> bool {
        self.state.borrow().plugins.is_active(JOURNAL_ID)
    }

    /// Checks plugin activation and notebook availability before a journal request.
    fn journal_action_ready(&self, notify_missing_notebook: bool) -> bool {
        if !self.journal_plugin_enabled() {
            return false;
        }
        if self.state.borrow().notebook.is_none() {
            if notify_missing_notebook {
                self.show_toast(&t("Open a notebook first"));
            }
            return false;
        }
        true
    }

    /// Rebuilds the primary menu and updates the `Ctrl+J` accelerator for plugin state.
    pub(in crate::app) fn apply_journal_plugin_state(&self) {
        let journal_enabled = self.journal_plugin_enabled();
        let menu = build_main_menu_model(journal_enabled);
        self.main_menu_button.set_menu_model(Some(&menu));
        let accels: &[&str] = if journal_enabled {
            &["<Control>j"]
        } else {
            &[]
        };
        if let Some(application) = self.window.application() {
            application.set_accels_for_action("win.today-journal", accels);
        }
    }

    /// Reconciles sidebar journal view visibility, toggle state, and stack page.
    pub(in crate::app) fn sync_sidebar_view(&self) {
        let (has_notebook, journal_enabled, requested_view) = {
            let state = self.state.borrow();
            (
                state.notebook.is_some(),
                state.plugins.is_active(JOURNAL_ID),
                state.sidebar_view,
            )
        };
        let available = journal_toggle_available(has_notebook, journal_enabled);
        let effective = effective_sidebar_view(requested_view, has_notebook, journal_enabled);
        let was_journal = requested_view == SidebarView::Journal;
        if effective != requested_view {
            let mut state = self.state.borrow_mut();
            state.sidebar_view = effective;
            if !available {
                state.journal_month = current_local_month();
            }
        }
        self.journal_toggle.set_visible(available);
        self.journal_toggle.set_sensitive(available);
        self.set_journal_toggle_active(effective == SidebarView::Journal);
        self.sidebar_stack
            .set_visible_child_name(effective.stack_name());
        if was_journal && effective == SidebarView::Tree {
            self.journal_calendar.clear();
        }
    }

    /// Handles user activation of the sidebar journal view toggle.
    pub(in crate::app) fn on_journal_toggled(&self, active: bool) {
        if self.state.borrow().transient.syncing_toggle == Some(SyncingToggle::Journal) {
            return;
        }
        if active {
            self.show_journal_view();
        } else {
            self.show_page_tree_view();
        }
    }

    /// Shows the sidebar journal calendar for the displayed month.
    pub(in crate::app) fn show_journal_view(&self) {
        if !self.journal_action_ready(false) {
            self.set_journal_toggle_active(false);
            return;
        }
        self.state.borrow_mut().sidebar_view = SidebarView::Journal;
        self.sidebar_stack.set_visible_child_name("journal");
        self.set_journal_toggle_active(true);
        self.refresh_journal_calendar();
        self.sync_controls();
    }

    /// Restores the sidebar page tree while keeping the open page intact.
    pub(in crate::app) fn show_page_tree_view(&self) {
        self.state.borrow_mut().sidebar_view = SidebarView::Tree;
        self.sidebar_stack.set_visible_child_name("tree");
        self.set_journal_toggle_active(false);
        self.sync_controls();
    }

    /// Refreshes the journal calendar marks only while the calendar view is visible.
    pub(in crate::app) fn refresh_journal_calendar_if_visible(&self) {
        let visible = {
            let state = self.state.borrow();
            state.sidebar_view == SidebarView::Journal
                && state.plugins.is_active(JOURNAL_ID)
                && state.notebook.is_some()
        };
        if visible {
            self.refresh_journal_calendar();
        }
    }

    /// Moves the displayed journal calendar month backward or forward.
    pub(in crate::app) fn shift_journal_calendar_month(&self, forward: bool) {
        if !self.journal_plugin_enabled() {
            return;
        }
        let shifted = {
            let state = self.state.borrow();
            shift_month(state.journal_month, forward)
        };
        self.state.borrow_mut().journal_month = shifted;
        self.refresh_journal_calendar();
    }

    /// Requests today's journal entry, requiring a notebook and resolving unsaved changes first.
    pub(in crate::app) fn request_today_journal(self: &Rc<Self>) {
        if self.journal_action_ready(true) && self.flush_pending_changes() {
            self.perform_today_journal();
        }
    }

    /// Opens today's journal entry after pending edits have been flushed.
    pub(in crate::app) fn perform_today_journal(self: &Rc<Self>) {
        if self.journal_plugin_enabled() {
            self.open_journal_for_date(Local::now().date_naive());
        }
    }

    /// Requests the journal date picker, requiring a notebook and resolving unsaved changes first.
    pub(in crate::app) fn request_journal_date(self: &Rc<Self>) {
        if self.journal_action_ready(true) && self.flush_pending_changes() {
            self.show_journal_date_dialog();
        }
    }

    /// Requests opening or creating the journal entry for a sidebar calendar day.
    pub(in crate::app) fn request_open_journal_day(self: &Rc<Self>, date: NaiveDate) {
        if self.journal_action_ready(false) && self.flush_pending_changes() {
            self.open_journal_for_date(date);
        }
    }

    /// Shows the calendar date dialog, defaulting to today and focusing the calendar on open.
    pub(in crate::app) fn show_journal_date_dialog(self: &Rc<Self>) {
        if !self.journal_plugin_enabled() {
            return;
        }
        let journal_title = t("Journal for Date");
        let open_label = t("Open");
        let action = Rc::new(ActionDialog::new(&journal_title, &open_label));
        let calendar = gtk::Calendar::new();
        set_accessible_label(&calendar, &t("Journal Date"));
        if let Ok(today) = glib::DateTime::now_local() {
            calendar.set_date(&today);
        }
        action.add_body(&calendar);

        let ui = Rc::clone(self);
        let action_click = Rc::clone(&action);
        let calendar_click = calendar.clone();
        action.confirm.connect_clicked(move |_| {
            let Some(date) = calendar_date(&calendar_click) else {
                action_click.set_error(&t("Choose a valid date"));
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

    /// Creates or reuses a dated journal note, refreshes the notebook, and opens the note.
    fn open_journal_for_date(self: &Rc<Self>, date: NaiveDate) {
        if !self.journal_plugin_enabled() {
            return;
        }
        let Some(root) = self.notebook_root() else {
            self.show_toast(&t("Couldn’t open journal"));
            return;
        };
        let folder = self
            .state
            .borrow()
            .notebook_settings
            .journal_folder()
            .to_path_buf();
        let relative = journal_relative_path_in(&folder, date);
        let exists = is_regular_file(&root.join(&relative));
        let template = if exists {
            None
        } else {
            self.template_body_for_new_page(&root)
        };
        match open_journal_note_with(
            &root,
            &folder,
            date,
            Local::now().fixed_offset(),
            template.as_deref(),
        ) {
            Ok(journal) => {
                if !self.reload_notebook_from_disk() {
                    return;
                }
                let mode = if journal.created {
                    ViewMode::Edit
                } else {
                    ViewMode::Read
                };
                let _ = self.open_relative_note_with_mode(&journal.relative_path, mode);
            }
            Err(_) => self.show_toast(&t("Couldn’t open journal")),
        }
    }
}
