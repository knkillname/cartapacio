use chrono::NaiveDate;

use super::calendar::{day_accessible_name, month_heading, shift_month};
use super::{effective_sidebar_view, journal_toggle_available};
use crate::app::SidebarView;

fn date(year: i32, month: u32, day: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, month, day).expect("valid date")
}

#[test]
fn journal_toggle_is_available_only_with_notebook_and_plugin() {
    assert!(journal_toggle_available(true, true));
    assert!(!journal_toggle_available(false, true));
    assert!(!journal_toggle_available(true, false));
    assert!(!journal_toggle_available(false, false));
}

#[test]
fn sidebar_view_falls_back_to_tree_without_notebook_or_plugin() {
    assert_eq!(
        effective_sidebar_view(SidebarView::Journal, true, true),
        SidebarView::Journal
    );
    assert_eq!(
        effective_sidebar_view(SidebarView::Journal, false, true),
        SidebarView::Tree
    );
    assert_eq!(
        effective_sidebar_view(SidebarView::Journal, true, false),
        SidebarView::Tree
    );
    assert_eq!(
        effective_sidebar_view(SidebarView::Tree, true, true),
        SidebarView::Tree
    );
}

#[test]
fn calendar_heading_and_day_names_include_month_year_and_entry_status() {
    assert_eq!(month_heading(2026, 12), "December 2026");
    assert_eq!(
        day_accessible_name(date(2026, 12, 14), true),
        "December 14, 2026, has entry"
    );
    assert_eq!(
        day_accessible_name(date(2026, 12, 15), false),
        "December 15, 2026, no entry"
    );
    assert_eq!(
        day_accessible_name(date(2024, 2, 29), true),
        "February 29, 2024, has entry"
    );
}

#[test]
fn calendar_month_shifting_crosses_year_boundaries() {
    assert_eq!(shift_month(date(2026, 12, 1), true), date(2027, 1, 1));
    assert_eq!(shift_month(date(2026, 1, 1), false), date(2025, 12, 1));
    assert_eq!(shift_month(date(2024, 2, 1), true), date(2024, 3, 1));
}
