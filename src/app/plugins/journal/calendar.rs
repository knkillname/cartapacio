//! Sidebar month calendar widgets and refresh logic.
//!
//! The calendar shows the displayed month in Monday-start weeks with a
//! non-color entry marker and accessible status per day. Selecting a day opens
//! or creates its journal entry through the shared journal flow, and the
//! calendar stays visible so the refreshed marks remain in view.

use std::collections::BTreeSet;
use std::rc::Weak;

use chrono::{Datelike, NaiveDate};
use gtk::prelude::*;
use gtk4 as gtk;

use cartapacio::i18n::{t, tf};
use cartapacio::plugins::journal::calendar::{entry_days, month_grid};

use crate::app::{ShellUi, set_accessible_label};

/// Header controls and day grid for the sidebar journal calendar.
pub(in crate::app) struct JournalCalendarWidgets {
    /// Root container inserted into the sidebar stack.
    pub(in crate::app) root: gtk::Box,
    /// Button that moves the displayed month to the previous month.
    pub(in crate::app) previous: gtk::Button,
    /// Button that moves the displayed month to the next month.
    pub(in crate::app) next: gtk::Button,
    /// Month and year heading above the day grid.
    pub(in crate::app) month_title: gtk::Label,
    /// Grid rebuilt with weekday headings, blank cells, and day buttons.
    pub(in crate::app) grid: gtk::Grid,
}

impl JournalCalendarWidgets {
    /// Removes all day cells and clears the month heading.
    pub(in crate::app) fn clear(&self) {
        self.month_title.set_label("");
        while let Some(child) = self.grid.first_child() {
            self.grid.remove(&child);
        }
    }
}

/// Builds the sidebar journal calendar widgets without connecting callbacks.
pub(in crate::app) fn build_journal_calendar() -> JournalCalendarWidgets {
    let root = gtk::Box::new(gtk::Orientation::Vertical, 8);
    root.set_margin_start(8);
    root.set_margin_end(8);
    root.set_margin_top(8);
    root.set_margin_bottom(8);
    root.set_hexpand(true);

    let header = gtk::Box::new(gtk::Orientation::Horizontal, 4);
    let previous = calendar_nav_button("go-previous-symbolic", &t("Previous Month"));
    let next = calendar_nav_button("go-next-symbolic", &t("Next Month"));
    let month_title = gtk::Label::builder().xalign(0.5).hexpand(true).build();
    month_title.add_css_class("heading");
    header.append(&previous);
    header.append(&month_title);
    header.append(&next);

    let grid = gtk::Grid::new();
    grid.set_column_homogeneous(true);
    grid.set_column_spacing(2);
    grid.set_row_spacing(2);
    grid.set_hexpand(true);

    root.append(&header);
    root.append(&grid);

    JournalCalendarWidgets {
        root,
        previous,
        next,
        month_title,
        grid,
    }
}

/// Builds one icon-only month navigation button with tooltip and accessible name.
fn calendar_nav_button(icon: &str, label: &str) -> gtk::Button {
    let button = gtk::Button::from_icon_name(icon);
    button.add_css_class("flat");
    button.set_tooltip_text(Some(label));
    set_accessible_label(&button, label);
    button
}

/// Builds a local `GLib` date-time for a calendar day and time.
fn local_date_time(year: i32, month: u32, day: u32) -> Option<gtk::glib::DateTime> {
    let month = i32::try_from(month).ok()?;
    let day = i32::try_from(day).ok()?;
    gtk::glib::DateTime::new(&gtk::glib::TimeZone::local(), year, month, day, 12, 0, 0.0).ok()
}

/// Formats a localized month name for a 1-based month number.
fn month_name(month: u32) -> String {
    local_date_time(2024, month, 1)
        .and_then(|date| date.format("%B").ok())
        .map_or_else(String::new, |value| value.to_string())
}

/// Returns localized short weekday names in Monday-start order.
fn weekday_names() -> Vec<String> {
    (0..7)
        .map(|offset| {
            local_date_time(2024, 1, offset + 1)
                .and_then(|date| date.format("%a").ok())
                .map_or_else(String::new, |value| value.to_string())
        })
        .collect()
}

/// Returns the display heading for a month and year using locale-aware formatting.
pub(in crate::app) fn month_heading(year: i32, month: u32) -> String {
    local_date_time(year, month, 1)
        .and_then(|date| date.format("%B %Y").ok())
        .map_or_else(|| year.to_string(), |value| value.to_string())
}

/// Returns the accessible name for a calendar day including localized status.
pub(in crate::app) fn day_accessible_name(date: NaiveDate, has_entry: bool) -> String {
    let status = if has_entry {
        t("has entry")
    } else {
        t("no entry")
    };
    tf(
        "%1$s %2$d, %3$d, %4$s",
        &[
            &month_name(date.month()),
            &date.day(),
            &date.year(),
            &status,
        ],
    )
}

/// Shifts a first-of-month date one month forward or backward, saturating on overflow.
pub(in crate::app) fn shift_month(month_start: NaiveDate, forward: bool) -> NaiveDate {
    let shifted = if forward {
        month_start.checked_add_months(chrono::Months::new(1))
    } else {
        month_start.checked_sub_months(chrono::Months::new(1))
    };
    shifted.unwrap_or(month_start)
}

impl ShellUi {
    /// Recomputes entry marks and rebuilds the calendar for the displayed month.
    pub(in crate::app) fn refresh_journal_calendar(&self) {
        let Some(root) = self.notebook_root() else {
            self.journal_calendar.clear();
            return;
        };
        let (month, folder) = {
            let state = self.state.borrow();
            (
                state.journal_month,
                state.notebook_settings.journal_folder().to_path_buf(),
            )
        };
        let days = entry_days(&root, &folder, month.year(), month.month());
        render_journal_calendar(&self.journal_calendar, month, &days, &self.self_weak);
    }
}

/// Rebuilds the calendar grid for `month` with marks from `days`.
fn render_journal_calendar(
    widgets: &JournalCalendarWidgets,
    month: NaiveDate,
    days: &BTreeSet<NaiveDate>,
    ui: &Weak<ShellUi>,
) {
    widgets.clear();
    widgets
        .month_title
        .set_label(&month_heading(month.year(), month.month()));

    for (column, weekday) in weekday_names().iter().enumerate() {
        let label = gtk::Label::new(Some(weekday));
        label.add_css_class("caption");
        label.add_css_class("dim-label");
        label.set_accessible_role(gtk::AccessibleRole::Presentation);
        if let Ok(column) = i32::try_from(column) {
            widgets.grid.attach(&label, column, 0, 1, 1);
        }
    }

    for (index, cell) in month_grid(month.year(), month.month())
        .into_iter()
        .enumerate()
    {
        let row = index / 7;
        let column = index % 7;
        let (Ok(column), Ok(row)) = (i32::try_from(column), i32::try_from(row + 1)) else {
            continue;
        };
        if let Some(date) = cell {
            let button = build_day_button(date, days.contains(&date), ui);
            widgets.grid.attach(&button, column, row, 1, 1);
        } else {
            let spacer = gtk::Box::new(gtk::Orientation::Vertical, 0);
            widgets.grid.attach(&spacer, column, row, 1, 1);
        }
    }
}

/// Builds one day button with its number, non-color entry marker, and accessible name.
fn build_day_button(date: NaiveDate, has_entry: bool, ui: &Weak<ShellUi>) -> gtk::Button {
    let button = gtk::Button::new();
    button.add_css_class("flat");
    button.set_hexpand(true);

    let content = gtk::Box::new(gtk::Orientation::Vertical, 0);
    content.set_halign(gtk::Align::Center);
    let number = gtk::Label::new(Some(&date.day().to_string()));
    number.add_css_class("body");
    number.set_halign(gtk::Align::Center);
    number.set_accessible_role(gtk::AccessibleRole::Presentation);
    let marker = gtk::Label::new(Some(if has_entry { "•" } else { " " }));
    marker.set_halign(gtk::Align::Center);
    marker.add_css_class("caption");
    marker.set_accessible_role(gtk::AccessibleRole::Presentation);
    content.append(&number);
    content.append(&marker);
    button.set_child(Some(&content));

    let accessible = day_accessible_name(date, has_entry);
    set_accessible_label(&button, &accessible);
    button.set_tooltip_text(Some(&accessible));

    let ui = ui.clone();
    button.connect_clicked(move |_| {
        let ui = ui.clone();
        let _ = gtk::glib::idle_add_local_once(move || {
            if let Some(ui) = ui.upgrade() {
                ui.request_open_journal_day(date);
            }
        });
    });
    button
}
