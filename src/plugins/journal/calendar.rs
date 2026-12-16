//! UI-independent month grid and journal entry-day detection helpers.
//!
//! The calendar view uses [`month_grid`] to lay out a month in Monday-start
//! weeks and [`entry_days`] to mark canonical journal files for the displayed
//! month. Both helpers stay free of GTK so they can be tested headlessly.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use chrono::{Datelike, NaiveDate};

use crate::notebook::journal::journal_relative_path_in;

/// Builds a Monday-start month grid with leading and trailing blanks.
///
/// Each cell is either a valid date in the requested month or `None` for a
/// padding cell. Returns an empty vector when `year` or `month` is invalid.
///
/// # Examples
///
/// ```
/// use cartapacio::plugins::journal::calendar::month_grid;
/// use chrono::NaiveDate;
///
/// let grid = month_grid(2026, 12);
/// assert_eq!(grid.len() % 7, 0);
/// assert_eq!(grid.iter().flatten().next(), NaiveDate::from_ymd_opt(2026, 12, 1).as_ref());
/// ```
#[must_use]
pub fn month_grid(year: i32, month: u32) -> Vec<Option<NaiveDate>> {
    let Some(first) = NaiveDate::from_ymd_opt(year, month, 1) else {
        return Vec::new();
    };
    let Some((next_year, next_month)) = next_month(year, month) else {
        return Vec::new();
    };
    let Some(next_first) = NaiveDate::from_ymd_opt(next_year, next_month, 1) else {
        return Vec::new();
    };
    let Ok(day_count) = u32::try_from((next_first - first).num_days()) else {
        return Vec::new();
    };
    let leading = usize::try_from(first.weekday().num_days_from_monday()).unwrap_or(0);
    let Ok(day_count_usize) = usize::try_from(day_count) else {
        return Vec::new();
    };
    let cells = leading + day_count_usize;
    let trailing = (7 - cells % 7) % 7;
    let mut grid = Vec::with_capacity(cells + trailing);
    grid.extend(std::iter::repeat_n(None, leading));
    grid.extend((1..=day_count).map(|day| NaiveDate::from_ymd_opt(year, month, day)));
    grid.extend(std::iter::repeat_n(None, trailing));
    grid
}

/// Returns the year and month immediately after `year`/`month`.
fn next_month(year: i32, month: u32) -> Option<(i32, u32)> {
    match month {
        1..=11 => Some((year, month + 1)),
        12 => year.checked_add(1).map(|next_year| (next_year, 1)),
        _ => None,
    }
}

/// Returns the days of a month whose canonical journal entry file exists.
///
/// Only regular, non-symlink files at
/// `<journal_folder>/YYYY/MM/YYYY-MM-DD.md` count. Missing or unreadable
/// folders and paths are treated as having no entry, so the sidebar calendar
/// never fails to render because of filesystem state.
///
/// # Examples
///
/// ```
/// use std::fs;
/// use std::path::Path;
///
/// use cartapacio::plugins::journal::calendar::entry_days;
/// use chrono::NaiveDate;
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-journal-calendar-example-{}",
///     std::process::id()
/// ));
/// let day_dir = root.join("Journal/2026/12");
/// fs::create_dir_all(&day_dir).unwrap();
/// fs::write(day_dir.join("2026-12-14.md"), "# 2026-12-14\n").unwrap();
/// let days = entry_days(&root, Path::new("Journal"), 2026, 12);
/// assert!(days.contains(&NaiveDate::from_ymd_opt(2026, 12, 14).unwrap()));
/// assert!(!days.contains(&NaiveDate::from_ymd_opt(2026, 12, 15).unwrap()));
/// let _ = fs::remove_dir_all(root);
/// ```
#[must_use]
pub fn entry_days(
    root: &Path,
    journal_folder: &Path,
    year: i32,
    month: u32,
) -> BTreeSet<NaiveDate> {
    month_grid(year, month)
        .into_iter()
        .flatten()
        .filter(|date| {
            let relative = journal_relative_path_in(journal_folder, *date);
            let full_path = root.join(relative);
            fs::symlink_metadata(&full_path)
                .is_ok_and(|metadata| metadata.is_file() && !metadata.file_type().is_symlink())
        })
        .collect()
}
