//! Extraction, aggregation, and completion of Markdown task list items.
//!
//! Task markers are recognized through the Markdown parser, so task-like text
//! inside code blocks is not treated as a task. Completion edits only the
//! exact `[ ]` marker range after re-reading the note, then saves through the
//! normal note path to refresh the update timestamp atomically.

use std::ffi::OsStr;
use std::ops::Range;
use std::path::{Component, Path, PathBuf};

use chrono::{DateTime, FixedOffset};
use pulldown_cmark::{Event, Parser};

use crate::document::markdown::markdown_options;
use crate::document::note::{NoteError, load_note, save_note};
use crate::notebook::Notebook;

/// A task list marker found in a Markdown note body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Task {
    /// Byte range of the checkbox marker in the note body.
    pub marker_range: Range<usize>,
    /// Whether the marker is checked (`[x]` or `[X]`).
    pub checked: bool,
    /// Trimmed task text following the marker on the same line.
    pub text: String,
}

/// A pending task associated with its source note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingTask {
    /// Source note path relative to the notebook root.
    pub note_relative_path: PathBuf,
    /// Source note title.
    pub note_title: String,
    /// Trimmed task text.
    pub text: String,
    /// Byte range of the pending marker in the source note body.
    pub marker_range: Range<usize>,
}

/// Aggregated pending tasks across a notebook and notes that could not be read.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PendingTasks {
    /// Unchecked tasks collected from readable notes.
    pub tasks: Vec<PendingTask>,
    /// Note paths that could not be read or parsed and were skipped.
    pub skipped_notes: Vec<PathBuf>,
}

/// Errors returned while completing a task.
#[derive(Debug, thiserror::Error)]
pub enum TaskError {
    /// The note path is absolute, hidden, not Markdown, or otherwise invalid.
    #[error("invalid note path")]
    InvalidPath,
    /// The expected `[ ]` marker no longer exists at the provided range.
    #[error("task marker changed or is invalid")]
    MarkerMismatch,
    /// Reading or saving the source note failed.
    #[error(transparent)]
    Note(#[from] NoteError),
}

/// Extracts all task list markers from a Markdown note body.
///
/// Markers inside code blocks are ignored because detection uses the Markdown
/// parser. Returned ranges refer to byte offsets in `body`.
///
/// # Examples
///
/// ```
/// use cartapacio::notebook::tasks::extract_tasks;
///
/// let tasks = extract_tasks("- [ ] Buy milk\n- [x] Send letter\n");
/// assert_eq!(tasks.len(), 2);
/// assert!(!tasks[0].checked);
/// assert_eq!(tasks[0].text, "Buy milk");
/// assert!(tasks[1].checked);
/// ```
#[must_use]
pub fn extract_tasks(body: &str) -> Vec<Task> {
    let mut tasks = Vec::new();
    for (event, range) in Parser::new_ext(body, markdown_options()).into_offset_iter() {
        let Event::TaskListMarker(checked) = event else {
            continue;
        };
        let text = task_text_after_marker(body, &range);
        tasks.push(Task {
            marker_range: range,
            checked,
            text,
        });
    }
    tasks
}

/// Returns trimmed task text from the end of the marker to the next line break.
fn task_text_after_marker(body: &str, marker_range: &Range<usize>) -> String {
    let line_end = body
        .get(marker_range.end..)
        .and_then(|rest| rest.find('\n'))
        .map_or(body.len(), |offset| marker_range.end + offset);
    body.get(marker_range.end..line_end)
        .map_or_else(String::new, |value| value.trim().to_owned())
}

/// Collects unchecked tasks from every note in a scanned notebook.
///
/// Notes that fail to load are recorded in [`PendingTasks::skipped_notes`]
/// instead of aborting the whole collection.
#[must_use]
pub fn collect_pending_tasks(notebook: &Notebook) -> PendingTasks {
    let mut result = PendingTasks::default();
    for relative_path in notebook.note_paths() {
        collect_note_tasks(&notebook.root, &relative_path, &mut result);
    }
    result
}

/// Loads one note and appends its unchecked tasks, recording read failures instead of aborting.
fn collect_note_tasks(root: &Path, relative_path: &Path, result: &mut PendingTasks) {
    match load_note(&root.join(relative_path)) {
        Ok(note) => {
            for task in extract_tasks(&note.body) {
                if !task.checked {
                    result.tasks.push(PendingTask {
                        note_relative_path: relative_path.to_path_buf(),
                        note_title: note.title.clone(),
                        text: task.text,
                        marker_range: task.marker_range,
                    });
                }
            }
        }
        Err(_) => result.skipped_notes.push(relative_path.to_path_buf()),
    }
}

/// Marks the exact pending task marker at the given body range as done and saves the note.
///
/// The note is re-read and the range is checked against `[ ]` before editing,
/// preventing a stale UI row from changing a different character if the file
/// changed on disk. Only the marker is replaced; the refreshed update
/// timestamp comes from the normal note save path.
///
/// # Errors
///
/// Returns an error when the path is invalid, the marker no longer matches `[ ]`, or the note
/// cannot be read or saved.
pub fn complete_task(
    root: &Path,
    note_relative_path: &Path,
    marker_range: Range<usize>,
    now: DateTime<FixedOffset>,
) -> Result<(), TaskError> {
    validate_note_path(note_relative_path)?;
    let full_path = root.join(note_relative_path);
    let mut note = load_note(&full_path)?;
    if note.body.get(marker_range.clone()) != Some("[ ]") {
        return Err(TaskError::MarkerMismatch);
    }
    note.body.replace_range(marker_range, "[x]");
    save_note(&full_path, &mut note, now)?;
    Ok(())
}

/// Validates that a task's source path is a non-hidden relative `.md` path.
///
/// Every component must be a normal non-hidden name; parent segments,
/// absolute paths, and hidden files are rejected before constructing a path.
fn validate_note_path(path: &Path) -> Result<(), TaskError> {
    if path.is_absolute() || path.extension() != Some(OsStr::new("md")) {
        return Err(TaskError::InvalidPath);
    }
    let mut has_normal_component = false;
    for component in path.components() {
        match component {
            Component::Normal(name) if !name.to_string_lossy().starts_with('.') => {
                has_normal_component = true;
            }
            _ => return Err(TaskError::InvalidPath),
        }
    }
    if has_normal_component {
        Ok(())
    } else {
        Err(TaskError::InvalidPath)
    }
}

#[cfg(test)]
mod tests {
    use super::{
        PendingTask, PendingTasks, Task, TaskError, collect_pending_tasks, complete_task,
        extract_tasks,
    };
    use crate::document::note::load_note;
    use crate::notebook::{scan_notebook, scan_notebook_with_ignored};
    use crate::test_support::TempDir;
    use chrono::{DateTime, FixedOffset};
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::{Path, PathBuf};

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    #[test]
    fn extracts_pending_and_done_tasks_with_exact_marker_ranges() {
        let body = "- [ ] Buy milk  \n- [x] Send letter\n- [X] Done\n- plain item\nParagraph";
        let tasks = extract_tasks(body);
        assert_eq!(tasks.len(), 3);
        assert_eq!(
            tasks[0],
            Task {
                marker_range: 2..5,
                checked: false,
                text: "Buy milk".to_owned(),
            }
        );
        assert_eq!(&body[tasks[0].marker_range.clone()], "[ ]");
        assert_eq!(
            tasks[1],
            Task {
                marker_range: 19..22,
                checked: true,
                text: "Send letter".to_owned(),
            }
        );
        assert_eq!(&body[tasks[1].marker_range.clone()], "[x]");
        assert_eq!(
            tasks[2],
            Task {
                marker_range: 37..40,
                checked: true,
                text: "Done".to_owned(),
            }
        );
        assert_eq!(&body[tasks[2].marker_range.clone()], "[X]");
    }

    #[test]
    fn fenced_code_task_examples_are_ignored() {
        let body = "- [ ] Real\n\n```md\n- [ ] Example\n```\n\n    - [x] Indented code\n";
        let tasks = extract_tasks(body);
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].text, "Real");
        assert!(!tasks[0].checked);
    }

    #[test]
    fn indented_and_nested_tasks_use_same_line_text() {
        let body = "  - [ ] Nested\n    continuation line\n1. [x] Numbered";
        let tasks = extract_tasks(body);
        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].text, "Nested");
        assert_eq!(tasks[1].text, "Numbered");
        assert!(tasks[1].checked);
    }

    #[test]
    fn collect_pending_tasks_aggregates_titles_skips_done_and_malformed() {
        let temp = TempDir::new("tasks-collect");
        temp.mkdir("Projects");
        temp.write(
            "a.md",
            "---\nmime: application/x-cartapacio-note\ntitle: Alpha\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\n---\n- [ ] One\n- [x] Done\n",
        );
        temp.write("Projects/plain.md", "- [ ] Two\n");
        temp.write(
            "broken.md",
            "---\nmime: application/x-cartapacio-note\ntitle: [bad\n---\n- [ ] Hidden\n",
        );
        let notebook = scan_notebook(temp.path()).expect("scan");
        let result = collect_pending_tasks(&notebook);
        assert_eq!(result.skipped_notes, Vec::<PathBuf>::new());
        assert_eq!(
            result.tasks,
            vec![PendingTask {
                note_relative_path: PathBuf::from("a.md"),
                note_title: "Alpha".to_owned(),
                text: "One".to_owned(),
                marker_range: 2..5,
            }]
        );
    }

    #[test]
    fn collect_pending_tasks_excludes_ignored_folders_and_refreshes_on_change() {
        let temp = TempDir::new("tasks-ignored-refresh");
        temp.write(
            "Home.md",
            "---\nmime: application/x-cartapacio-note\n---\n- [ ] Visible task\n",
        );
        temp.write(
            "Archive.md",
            "---\nmime: application/x-cartapacio-note\n---\n- [ ] Hidden root task\n",
        );
        temp.write(
            "Archive/2026/Old.md",
            "---\nmime: application/x-cartapacio-note\n---\n- [ ] Hidden child task\n",
        );
        let all = scan_notebook(temp.path()).expect("scan all pages");
        let before = collect_pending_tasks(&all);
        let before_texts: Vec<&str> = before.tasks.iter().map(|task| task.text.as_str()).collect();
        assert_eq!(
            before_texts,
            vec!["Hidden root task", "Hidden child task", "Visible task"]
        );

        let ignored = scan_notebook_with_ignored(temp.path(), &[PathBuf::from("Archive")])
            .expect("scan ignored pages");
        let after = collect_pending_tasks(&ignored);
        assert_eq!(
            after
                .tasks
                .iter()
                .map(|task| (task.text.as_str(), task.note_relative_path.as_path()))
                .collect::<Vec<_>>(),
            vec![("Visible task", Path::new("Home.md"))]
        );
        assert!(temp.path().join("Archive.md").is_file());
        assert!(temp.path().join("Archive/2026/Old.md").is_file());

        let refreshed = collect_pending_tasks(&scan_notebook(temp.path()).expect("rescan all"));
        assert_eq!(refreshed.tasks.len(), 3);
    }

    #[test]
    fn complete_task_preserves_bytes_metadata_and_refreshes_updated() {
        let temp = TempDir::new("tasks-complete");
        let body_prefix = "---\nmime: application/x-cartapacio-note\ntitle: Tasks\ncreated: 2026-01-01T00:00:00+00:00\nupdated: 2026-01-02T00:00:00+00:00\ntags:\n  - work\n---\n";
        temp.write(
            "tasks.md",
            &format!("{body_prefix}- [ ] Buy milk\n- [ ] Other\n"),
        );
        let loaded = load_note(&temp.path().join("tasks.md")).unwrap();
        let tasks = extract_tasks(&loaded.body);
        let range = tasks[0].marker_range.clone();
        let now = timestamp("2026-12-14T12:00:00+00:00");
        complete_task(temp.path(), Path::new("tasks.md"), range, now).expect("complete");
        let reloaded = load_note(&temp.path().join("tasks.md")).unwrap();
        assert_eq!(reloaded.body, "- [x] Buy milk\n- [ ] Other\n");
        assert_eq!(reloaded.updated, now);
        assert_eq!(reloaded.created, timestamp("2026-01-01T00:00:00+00:00"));
        assert_eq!(
            reloaded.metadata.get("tags"),
            serde_yaml_ng::from_str::<serde_yaml_ng::Value>("tags: [work]\n")
                .unwrap()
                .get("tags")
        );
        let pending = extract_tasks(&reloaded.body)
            .into_iter()
            .filter(|task| !task.checked)
            .collect::<Vec<_>>();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].text, "Other");
    }

    #[test]
    fn complete_task_rejects_mismatch_and_missing_or_escaping_paths() {
        let temp = TempDir::new("tasks-errors");
        temp.write(
            "note.md",
            "---\nmime: application/x-cartapacio-note\n---\n- [ ] Task\n",
        );
        let original = fs::read(temp.path().join("note.md")).unwrap();
        let error = complete_task(
            temp.path(),
            Path::new("note.md"),
            5..8,
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("mismatch");
        assert!(matches!(error, TaskError::MarkerMismatch));
        assert_eq!(fs::read(temp.path().join("note.md")).unwrap(), original);

        let error = complete_task(
            temp.path(),
            Path::new("missing.md"),
            2..5,
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("missing");
        assert!(matches!(error, TaskError::Note(_)));

        let error = complete_task(
            temp.path(),
            Path::new("../outside.md"),
            2..5,
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("escape");
        assert!(matches!(error, TaskError::InvalidPath));
    }

    #[test]
    fn complete_task_failure_leaves_file_unchanged() {
        let temp = TempDir::new("tasks-unwritable");
        temp.mkdir("locked");
        temp.write(
            "locked/note.md",
            "---\nmime: application/x-cartapacio-note\n---\n- [ ] Task\n",
        );
        let locked = temp.path().join("locked");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o555)).unwrap();
        let before = fs::read(temp.path().join("locked/note.md")).unwrap();
        let error = complete_task(
            temp.path(),
            Path::new("locked/note.md"),
            2..5,
            timestamp("2026-12-14T12:00:00+00:00"),
        )
        .expect_err("unwritable");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(matches!(error, TaskError::Note(_)));
        assert_eq!(
            fs::read(temp.path().join("locked/note.md")).unwrap(),
            before
        );
    }

    #[test]
    fn public_types_are_constructible() {
        let _ = PendingTasks::default();
        let _: fn(&str) -> Vec<Task> = extract_tasks;
    }
}
