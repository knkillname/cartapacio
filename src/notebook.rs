use std::ffi::OsStr;
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NoteEntry {
    pub name: String,
    pub relative_path: PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub name: String,
    pub relative_path: PathBuf,
    pub sections: Vec<Self>,
    pub notes: Vec<NoteEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notebook {
    pub root: PathBuf,
    pub sections: Vec<Section>,
    pub notes: Vec<NoteEntry>,
}

#[derive(Debug)]
pub enum NotebookError {
    Io { path: PathBuf, source: io::Error },
}

impl fmt::Display for NotebookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io { path, source } => {
                write!(f, "cannot read {}: {source}", path.display())
            }
        }
    }
}

impl std::error::Error for NotebookError {}

impl Section {
    #[must_use]
    pub fn has_notes(&self) -> bool {
        !self.notes.is_empty() || self.sections.iter().any(Self::has_notes)
    }
}

impl Notebook {
    #[must_use]
    pub fn has_notes(&self) -> bool {
        !self.notes.is_empty() || self.sections.iter().any(Section::has_notes)
    }
}

/// Scans a notebook root folder and returns its nested sections and notes.
///
/// # Errors
///
/// Returns an error when the root, or any nested non-hidden directory, cannot be read.
pub fn scan_notebook(root: &Path) -> Result<Notebook, NotebookError> {
    let canonical_root = fs::canonicalize(root).map_err(|source| NotebookError::Io {
        path: root.to_path_buf(),
        source,
    })?;
    let mut notebook = Notebook {
        root: canonical_root.clone(),
        sections: Vec::new(),
        notes: Vec::new(),
    };
    scan_directory(
        &canonical_root,
        Path::new(""),
        &mut notebook.sections,
        &mut notebook.notes,
    )?;
    sort_sections(&mut notebook.sections);
    sort_notes(&mut notebook.notes);
    Ok(notebook)
}

fn scan_directory(
    directory: &Path,
    relative: &Path,
    sections: &mut Vec<Section>,
    notes: &mut Vec<NoteEntry>,
) -> Result<(), NotebookError> {
    let entries = fs::read_dir(directory).map_err(|source| NotebookError::Io {
        path: directory.to_path_buf(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| NotebookError::Io {
            path: directory.to_path_buf(),
            source,
        })?;
        let entry_path = entry.path();
        let file_type = entry.file_type().map_err(|source| NotebookError::Io {
            path: entry_path.clone(),
            source,
        })?;
        let name = entry.file_name();
        if file_type.is_symlink() || is_hidden(&name) {
            continue;
        }
        let relative_path = if relative.as_os_str().is_empty() {
            PathBuf::from(&name)
        } else {
            relative.join(&name)
        };
        if file_type.is_dir() {
            let mut section = Section {
                name: name.to_string_lossy().into_owned(),
                relative_path: relative_path.clone(),
                sections: Vec::new(),
                notes: Vec::new(),
            };
            scan_directory(
                &entry_path,
                &relative_path,
                &mut section.sections,
                &mut section.notes,
            )?;
            sort_sections(&mut section.sections);
            sort_notes(&mut section.notes);
            sections.push(section);
        } else if file_type.is_file() && entry_path.extension() == Some(OsStr::new("md")) {
            let stem = entry_path.file_stem().map_or_else(
                || name.to_string_lossy().into_owned(),
                |value| value.to_string_lossy().into_owned(),
            );
            notes.push(NoteEntry {
                name: stem,
                relative_path,
            });
        }
    }
    Ok(())
}

fn is_hidden(name: &OsStr) -> bool {
    name.to_string_lossy().starts_with('.')
}

fn sort_sections(sections: &mut [Section]) {
    sections.sort_by(|left, right| {
        compare_entries(
            (&left.name, &left.relative_path),
            (&right.name, &right.relative_path),
        )
    });
}

fn sort_notes(notes: &mut [NoteEntry]) {
    notes.sort_by(|left, right| {
        compare_entries(
            (&left.name, &left.relative_path),
            (&right.name, &right.relative_path),
        )
    });
}

fn compare_entries(
    (left_name, left_path): (&str, &PathBuf),
    (right_name, right_path): (&str, &PathBuf),
) -> std::cmp::Ordering {
    left_name
        .to_lowercase()
        .cmp(&right_name.to_lowercase())
        .then_with(|| left_name.cmp(right_name))
        .then_with(|| left_path.cmp(right_path))
}

#[cfg(test)]
mod tests {
    use super::{NotebookError, scan_notebook};
    use crate::test_support::TempDir;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::fs::symlink;
    use std::path::PathBuf;

    fn note(name: &str, relative: &str) -> (String, PathBuf) {
        (name.to_owned(), PathBuf::from(relative))
    }

    fn pairs(notes: &[super::NoteEntry]) -> Vec<(String, PathBuf)> {
        notes
            .iter()
            .map(|entry| (entry.name.clone(), entry.relative_path.clone()))
            .collect()
    }

    #[test]
    fn existing_folder_opens_with_nested_sections_and_notes() {
        let temp = TempDir::new("nested");
        temp.write("Root.md", "# Root");
        temp.write("Projects/Plan.md", "# Plan");
        temp.write("Projects/2026/Q1.md", "# Q1");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(notebook.root, fs::canonicalize(temp.path()).unwrap());
        assert_eq!(pairs(&notebook.notes), vec![note("Root", "Root.md")]);
        assert_eq!(notebook.sections.len(), 1);
        let projects = &notebook.sections[0];
        assert_eq!(projects.name, "Projects");
        assert_eq!(projects.relative_path, PathBuf::from("Projects"));
        assert_eq!(
            pairs(&projects.notes),
            vec![note("Plan", "Projects/Plan.md")]
        );
        assert_eq!(projects.sections.len(), 1);
        let year = &projects.sections[0];
        assert_eq!(year.name, "2026");
        assert_eq!(year.relative_path, PathBuf::from("Projects/2026"));
        assert_eq!(pairs(&year.notes), vec![note("Q1", "Projects/2026/Q1.md")]);
    }

    #[test]
    fn other_entries_hidden_files_and_symlinks_are_ignored() {
        let temp = TempDir::new("ignore");
        temp.write("Visible.md", "note");
        temp.write("notes.txt", "ignored");
        temp.write(".hidden.md", "ignored");
        temp.write(".hidden/Secret.md", "ignored");
        temp.write("Assets/Logo.png", "ignored");
        let external = TempDir::new("external");
        external.write("Outside.md", "outside");
        symlink(
            external.path().join("Outside.md"),
            temp.path().join("Linked.md"),
        )
        .unwrap();
        symlink(external.path(), temp.path().join("LinkedFolder")).unwrap();

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert_eq!(pairs(&notebook.notes), vec![note("Visible", "Visible.md")]);
        assert_eq!(notebook.sections.len(), 1);
        assert_eq!(notebook.sections[0].name, "Assets");
        assert_eq!(notebook.sections[0].notes, Vec::<super::NoteEntry>::new());
        assert_eq!(notebook.sections[0].sections, Vec::<super::Section>::new());
    }

    #[test]
    fn folders_precede_notes_and_groups_sort_case_insensitively() {
        let temp = TempDir::new("order");
        temp.write("beta.md", "b");
        temp.write("Alpha.md", "a");
        temp.write("zebra/Note.md", "z");
        temp.write("Apple/Note.md", "a");
        temp.write("beta/Note.md", "b");

        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        let section_names: Vec<&str> = notebook
            .sections
            .iter()
            .map(|section| section.name.as_str())
            .collect();
        assert_eq!(section_names, vec!["Apple", "beta", "zebra"]);
        assert_eq!(
            pairs(&notebook.notes),
            vec![note("Alpha", "Alpha.md"), note("beta", "beta.md")]
        );
    }

    #[test]
    fn empty_notebook_has_no_notes_or_sections() {
        let temp = TempDir::new("empty");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(!notebook.has_notes());
        assert_eq!(notebook.sections, Vec::<super::Section>::new());
        assert_eq!(notebook.notes, Vec::<super::NoteEntry>::new());
    }

    #[test]
    fn notebook_with_only_folders_has_no_notes() {
        let temp = TempDir::new("folders-only");
        temp.mkdir("Empty");
        temp.write("Other/readme.txt", "not a note");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(!notebook.has_notes());
        assert_eq!(notebook.sections.len(), 2);
    }

    #[test]
    fn nested_notes_make_notebook_non_empty() {
        let temp = TempDir::new("has-notes");
        temp.write("Projects/Plan.md", "note");
        let notebook = scan_notebook(temp.path()).expect("scan succeeds");
        assert!(notebook.has_notes());
    }

    #[test]
    fn missing_root_is_an_error() {
        let temp = TempDir::new("missing");
        let missing = temp.path().join("does-not-exist");
        let error = scan_notebook(&missing).expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn unreadable_root_is_an_error() {
        let temp = TempDir::new("unreadable-root");
        let root = temp.path().join("locked");
        fs::create_dir(&root).unwrap();
        fs::set_permissions(&root, fs::Permissions::from_mode(0o000)).unwrap();
        let result = scan_notebook(&root);
        fs::set_permissions(&root, fs::Permissions::from_mode(0o755)).unwrap();
        let error = result.expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn unreadable_nested_directory_is_an_error() {
        let temp = TempDir::new("unreadable-nested");
        let nested = temp.path().join("locked");
        fs::create_dir(&nested).unwrap();
        fs::set_permissions(&nested, fs::Permissions::from_mode(0o000)).unwrap();
        let result = scan_notebook(temp.path());
        fs::set_permissions(&nested, fs::Permissions::from_mode(0o755)).unwrap();
        let error = result.expect_err("scan fails");
        assert!(matches!(error, NotebookError::Io { .. }));
    }

    #[test]
    fn display_error_mentions_path() {
        let error = NotebookError::Io {
            path: PathBuf::from("/tmp/example"),
            source: std::io::Error::new(std::io::ErrorKind::NotFound, "missing"),
        };
        assert!(error.to_string().contains("/tmp/example"));
        let _: &dyn std::error::Error = &error;
    }
}
