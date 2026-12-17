//! Dated journal note conventions and creation.
//!
//! Journal entries are ordinary notes stored under
//! `<folder>/YYYY/MM/YYYY-MM-DD.md`, where `<folder>` defaults to `Journal`
//! and can be configured per notebook. Opening an existing marker-valid entry
//! leaves its bytes untouched; opening a missing entry creates its parent page
//! folders and a new note carrying the Cartapacio marker with the date as its
//! title, rejecting blocked, non-regular, or non-note paths. Intermediate
//! folders appear as pending pages in the unified page tree.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Datelike, FixedOffset, NaiveDate};

use crate::document::note::load_note;
use crate::notebook::config::DEFAULT_JOURNAL_FOLDER;
use crate::notebook::{NoteManagementError, create_note_at_path_with_template};

/// Result of opening a dated journal note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JournalOpen {
    /// Journal note path relative to the notebook root.
    pub relative_path: PathBuf,
    /// Whether the note was created by this call.
    pub created: bool,
}

/// Returns the notebook-relative path for a date's default journal entry.
///
/// The path mirrors `Journal/YYYY/MM/YYYY-MM-DD.md` with zero-padded month and
/// day components.
#[must_use]
pub fn journal_relative_path(date: NaiveDate) -> PathBuf {
    journal_relative_path_in(Path::new(DEFAULT_JOURNAL_FOLDER), date)
}

/// Returns the notebook-relative path for a date under a configured journal folder.
///
/// The folder is relative to the notebook root and the `YYYY/MM/YYYY-MM-DD.md`
/// layout is preserved with zero-padded month and day components.
///
/// # Examples
///
/// ```
/// use std::path::{Path, PathBuf};
///
/// use cartapacio::notebook::journal::journal_relative_path_in;
/// use chrono::NaiveDate;
///
/// let date = NaiveDate::from_ymd_opt(2026, 12, 14).unwrap();
/// assert_eq!(
///     journal_relative_path_in(Path::new("Diario"), date),
///     PathBuf::from("Diario/2026/12/2026-12-14.md")
/// );
/// ```
#[must_use]
pub fn journal_relative_path_in(folder: &Path, date: NaiveDate) -> PathBuf {
    let year = date.year();
    let month = date.month();
    let mut path = folder.to_path_buf();
    path.push(format!("{year:04}"));
    path.push(format!("{month:02}"));
    path.push(format!("{}.md", journal_title(date)));
    path
}

/// Returns the ISO-style `YYYY-MM-DD` title used for a journal entry.
#[must_use]
pub fn journal_title(date: NaiveDate) -> String {
    let year = date.year();
    let month = date.month();
    let day = date.day();
    format!("{year:04}-{month:02}-{day:02}")
}

/// Opens the journal note for a date, creating it with managed front matter if missing.
///
/// Existing marker-valid note files are left byte-for-byte unchanged. Missing
/// paths, including missing `Journal` folders, are created with the date as
/// title and a managed marker header. A path occupied by a directory, symlink,
/// non-regular file, or non-note Markdown file is rejected without touching it.
///
/// # Errors
///
/// Returns an error when the journal path is blocked or the note cannot be created.
pub fn open_journal_note(
    root: &Path,
    date: NaiveDate,
    now: DateTime<FixedOffset>,
) -> Result<JournalOpen, NoteManagementError> {
    open_journal_note_with(root, Path::new(DEFAULT_JOURNAL_FOLDER), date, now, None)
}

/// Opens or creates a journal note under `folder` with optional template body.
///
/// Existing regular files are left byte-for-byte unchanged. Missing folders
/// along `<folder>/YYYY/MM/YYYY-MM-DD.md` are created, and new notes append a
/// non-blank `template_body` below the automatic date title heading.
///
/// # Errors
///
/// Returns an error when the journal path is blocked or the note cannot be created.
pub fn open_journal_note_with(
    root: &Path,
    folder: &Path,
    date: NaiveDate,
    now: DateTime<FixedOffset>,
    template_body: Option<&str>,
) -> Result<JournalOpen, NoteManagementError> {
    let relative_path = journal_relative_path_in(folder, date);
    let full_path = root.join(&relative_path);
    match fs::symlink_metadata(&full_path) {
        Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => {
            load_note(&full_path).map_err(|_| NoteManagementError::InvalidPath {
                reason: format!(
                    "journal path is not a Cartapacio note: {}",
                    relative_path.display()
                ),
            })?;
            Ok(JournalOpen {
                relative_path,
                created: false,
            })
        }
        Ok(_) => Err(NoteManagementError::InvalidPath {
            reason: format!(
                "journal path is not a regular file: {}",
                relative_path.display()
            ),
        }),
        Err(source)
            if matches!(
                source.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
            ) =>
        {
            create_note_at_path_with_template(
                root,
                &relative_path,
                &journal_title(date),
                now,
                template_body,
            )?;
            Ok(JournalOpen {
                relative_path,
                created: true,
            })
        }
        Err(source) => Err(NoteManagementError::Io {
            path: full_path,
            source,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        JournalOpen, journal_relative_path, journal_relative_path_in, journal_title,
        open_journal_note, open_journal_note_with,
    };
    use crate::document::note::load_note;
    use crate::notebook::NoteManagementError;
    use crate::test_support::TempDir;
    use chrono::{DateTime, FixedOffset, NaiveDate};
    use std::fs;
    use std::path::{Path, PathBuf};

    fn date(year: i32, month: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(year, month, day).expect("valid date")
    }

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    #[test]
    fn journal_paths_are_zero_padded_and_include_leap_days() {
        assert_eq!(
            journal_relative_path(date(2026, 12, 14)),
            PathBuf::from("Journal/2026/12/2026-12-14.md")
        );
        assert_eq!(
            journal_relative_path(date(2025, 1, 5)),
            PathBuf::from("Journal/2025/01/2025-01-05.md")
        );
        assert_eq!(
            journal_relative_path(date(2024, 2, 29)),
            PathBuf::from("Journal/2024/02/2024-02-29.md")
        );
        assert_eq!(journal_title(date(2025, 1, 5)), "2025-01-05");
        assert_eq!(journal_title(date(2024, 2, 29)), "2024-02-29");
    }

    #[test]
    fn configured_journal_folder_preserves_year_month_layout() {
        assert_eq!(
            journal_relative_path_in(Path::new("Diario"), date(2026, 12, 14)),
            PathBuf::from("Diario/2026/12/2026-12-14.md")
        );
        assert_eq!(
            journal_relative_path_in(Path::new("Notes/Journal"), date(2025, 1, 5)),
            PathBuf::from("Notes/Journal/2025/01/2025-01-05.md")
        );
    }

    #[test]
    fn opening_missing_configured_journal_applies_template_and_creates_folders() {
        let temp = TempDir::new("journal-configured-template");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let result = open_journal_note_with(
            temp.path(),
            Path::new("Diario"),
            date(2026, 12, 14),
            now,
            Some("## Notes\n\n- [ ] Review\n"),
        )
        .expect("open configured journal succeeds");
        assert_eq!(
            result,
            JournalOpen {
                relative_path: PathBuf::from("Diario/2026/12/2026-12-14.md"),
                created: true,
            }
        );
        let loaded = load_note(&temp.path().join("Diario/2026/12/2026-12-14.md"))
            .expect("load created journal");
        assert_eq!(loaded.title, "2026-12-14");
        assert_eq!(loaded.body, "# 2026-12-14\n\n## Notes\n\n- [ ] Review\n");
        assert!(temp.path().join("Diario/2026/12").is_dir());
    }

    #[test]
    fn opening_existing_configured_journal_preserves_bytes_without_applying_template() {
        let temp = TempDir::new("journal-configured-existing");
        let contents =
            "---\nmime: application/x-cartapacio-note\ntitle: Keep Me\n---\nExisting body\n";
        temp.write("Diario/2026/12/2026-12-14.md", contents);
        let result = open_journal_note_with(
            temp.path(),
            Path::new("Diario"),
            date(2026, 12, 14),
            timestamp("2026-12-14T10:00:00+00:00"),
            Some("## Template\n"),
        )
        .expect("open existing journal succeeds");
        assert!(!result.created);
        assert_eq!(
            fs::read_to_string(temp.path().join("Diario/2026/12/2026-12-14.md")).unwrap(),
            contents
        );
    }

    #[test]
    fn opening_missing_journal_creates_note_and_folders() {
        let temp = TempDir::new("journal-create");
        let now = timestamp("2026-12-14T10:00:00+00:00");
        let result =
            open_journal_note(temp.path(), date(2026, 12, 14), now).expect("open journal succeeds");
        assert_eq!(
            result,
            JournalOpen {
                relative_path: PathBuf::from("Journal/2026/12/2026-12-14.md"),
                created: true,
            }
        );
        let loaded = load_note(&temp.path().join("Journal/2026/12/2026-12-14.md"))
            .expect("load created journal");
        assert_eq!(loaded.title, "2026-12-14");
        assert_eq!(loaded.created, now);
        assert_eq!(loaded.updated, now);
        assert_eq!(loaded.body, "# 2026-12-14\n");
        assert!(temp.path().join("Journal/2026/12").is_dir());
    }

    #[test]
    fn opening_existing_journal_leaves_bytes_unchanged() {
        let temp = TempDir::new("journal-existing");
        let contents = "---\nmime: application/x-cartapacio-note\ntitle: Keep Me\ncustom: yes\n---\nExisting body\n";
        temp.write("Journal/2026/12/2026-12-14.md", contents);
        let result = open_journal_note(
            temp.path(),
            date(2026, 12, 14),
            timestamp("2026-12-14T10:00:00+00:00"),
        )
        .expect("open journal succeeds");
        assert_eq!(
            result,
            JournalOpen {
                relative_path: PathBuf::from("Journal/2026/12/2026-12-14.md"),
                created: false,
            }
        );
        assert_eq!(
            fs::read_to_string(temp.path().join("Journal/2026/12/2026-12-14.md")).unwrap(),
            contents
        );
    }

    #[test]
    fn blocked_journal_path_reports_error_and_creates_nothing() {
        let temp = TempDir::new("journal-blocked");
        temp.write("Journal", "blocking file");
        let error = open_journal_note(
            temp.path(),
            date(2026, 12, 14),
            timestamp("2026-12-14T10:00:00+00:00"),
        )
        .expect_err("journal creation fails");
        assert!(matches!(error, NoteManagementError::InvalidPath { .. }));
        assert_eq!(
            fs::read_to_string(temp.path().join("Journal")).unwrap(),
            "blocking file"
        );
        assert!(!temp.path().join("Journal/2026").exists());
    }

    #[test]
    fn journal_module_exposes_expected_error_type() {
        let _: fn(
            &Path,
            NaiveDate,
            DateTime<FixedOffset>,
        ) -> Result<JournalOpen, NoteManagementError> = open_journal_note;
    }
}
