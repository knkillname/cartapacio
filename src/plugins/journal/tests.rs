use std::collections::BTreeSet;
use std::fs;
use std::os::unix::fs::symlink;
use std::path::Path;

use chrono::NaiveDate;

use super::calendar::{entry_days, month_grid};
use super::{JOURNAL_ID, JournalPlugin};
use crate::plugins::ShellPlugin;
use crate::test_support::TempDir;

fn date(year: i32, month: u32, day: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, month, day).expect("valid date")
}

#[test]
fn journal_descriptor_is_available_default_enabled_and_kebab_case() {
    let descriptor = JournalPlugin.descriptor();
    assert_eq!(descriptor.id, JOURNAL_ID);
    assert_eq!(descriptor.id, "journal");
    assert_eq!(descriptor.label, "Journal");
    assert_ne!(descriptor.description.trim(), "");
    assert!(descriptor.default_enabled);
    assert!(descriptor.availability.is_available());
}

#[test]
fn month_grid_starts_on_monday_and_covers_the_whole_month() {
    let grid = month_grid(2026, 12);
    assert_eq!(grid.len() % 7, 0);
    assert_eq!(grid.first(), Some(&None));
    assert_eq!(grid[1], Some(date(2026, 12, 1)));
    assert_eq!(grid.iter().flatten().count(), 31);
    assert_eq!(grid.iter().flatten().next(), Some(&date(2026, 12, 1)));
    assert_eq!(grid.iter().flatten().next_back(), Some(&date(2026, 12, 31)));
}

#[test]
fn month_grid_handles_leap_days_and_year_rollover() {
    let leap = month_grid(2024, 2);
    assert_eq!(leap.iter().flatten().count(), 29);
    assert!(leap.contains(&Some(date(2024, 2, 29))));

    let non_leap = month_grid(2025, 2);
    assert_eq!(non_leap.iter().flatten().count(), 28);
    assert_eq!(
        non_leap.iter().flatten().next_back(),
        Some(&date(2025, 2, 28))
    );

    let december = month_grid(2026, 12);
    assert!(december.contains(&Some(date(2026, 12, 31))));
    assert_eq!(
        month_grid(2027, 1).iter().flatten().next(),
        Some(&date(2027, 1, 1))
    );
    assert_eq!(month_grid(2026, 0), Vec::<Option<NaiveDate>>::new());
    assert_eq!(month_grid(2026, 13), Vec::<Option<NaiveDate>>::new());
}

#[test]
fn entry_days_marks_only_regular_canonical_files_in_configured_folder() {
    let temp = TempDir::new("journal-plugin-entry-days");
    temp.write("Journal/2026/12/2026-12-14.md", "# 2026-12-14\n");
    temp.write("Diario/2026/12/2026-12-18.md", "# 2026-12-18\n");
    temp.write("Journal/2026/12/2026-12-15.md.bak", "not canonical\n");
    temp.write("Journal/2026/12/not-a-date.md", "not canonical\n");
    temp.mkdir("Journal/2026/12/2026-12-20.md");

    let standard = entry_days(temp.path(), Path::new("Journal"), 2026, 12);
    assert!(standard.contains(&date(2026, 12, 14)));
    assert!(!standard.contains(&date(2026, 12, 15)));
    assert!(!standard.contains(&date(2026, 12, 18)));
    assert!(!standard.contains(&date(2026, 12, 20)));

    let configured = entry_days(temp.path(), Path::new("Diario"), 2026, 12);
    assert_eq!(
        configured.into_iter().collect::<Vec<_>>(),
        vec![date(2026, 12, 18)]
    );
}

#[test]
fn entry_days_ignores_missing_folders_and_symlinked_entries() {
    let temp = TempDir::new("journal-plugin-symlink");
    assert!(entry_days(temp.path(), Path::new("Journal"), 2026, 12).is_empty());

    temp.write("Journal/2026/12/2026-12-10.md", "# Target\n");
    let link = temp.path().join("Journal/2026/12/2026-12-11.md");
    symlink(temp.path().join("Journal/2026/12/2026-12-10.md"), &link).expect("create symlink");

    let days = entry_days(temp.path(), Path::new("Journal"), 2026, 12);
    assert!(days.contains(&date(2026, 12, 10)));
    assert!(!days.contains(&date(2026, 12, 11)));
}

#[test]
fn entry_days_refreshes_after_creating_and_removing_entries() {
    let temp = TempDir::new("journal-plugin-refresh");
    assert!(entry_days(temp.path(), Path::new("Journal"), 2026, 12).is_empty());

    temp.write("Journal/2026/12/2026-12-14.md", "# 2026-12-14\n");
    let marked = entry_days(temp.path(), Path::new("Journal"), 2026, 12);
    assert!(marked.contains(&date(2026, 12, 14)));

    fs::remove_file(temp.path().join("Journal/2026/12/2026-12-14.md")).unwrap();
    assert!(entry_days(temp.path(), Path::new("Journal"), 2026, 12).is_empty());
}

#[test]
fn entry_days_crosses_month_and_year_boundaries() {
    let temp = TempDir::new("journal-plugin-boundaries");
    temp.write("Journal/2023/12/2023-12-31.md", "# Last\n");
    temp.write("Journal/2024/01/2024-01-01.md", "# First\n");
    temp.write("Journal/2024/02/2024-02-29.md", "# Leap\n");

    assert_eq!(
        entry_days(temp.path(), Path::new("Journal"), 2023, 12),
        BTreeSet::from([date(2023, 12, 31)])
    );
    assert_eq!(
        entry_days(temp.path(), Path::new("Journal"), 2024, 1),
        BTreeSet::from([date(2024, 1, 1)])
    );
    assert_eq!(
        entry_days(temp.path(), Path::new("Journal"), 2024, 2),
        BTreeSet::from([date(2024, 2, 29)])
    );
}
