//! Resolution and preparation of the initial page opened with a notebook.
//!
//! This module owns the UI-independent decision between a configured initial
//! page, an existing namesake page, an implicit namesake draft, and creating a
//! missing namesake page. The GTK shell maps the returned plan to Read/Edit
//! view changes, focus, sidebar refreshes, and toast messages without
//! duplicating file-system or configuration logic.

use std::path::PathBuf;

use chrono::{DateTime, FixedOffset};

use crate::note::load_note;
use crate::notebook::{Notebook, create_note, page_base_from_content, page_content_path};
use crate::notebook_config::load_config;

/// Action the shell should take for the resolved initial page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InitialPageTarget {
    /// Open an existing content page or directory-backed implicit draft.
    Open {
        /// Notebook-rooted content path to open.
        content_path: PathBuf,
        /// Whether the page is an implicit directory draft with no `.md` file yet.
        draft: bool,
    },
    /// A new namesake page was created and must be reopened after rescanning.
    Created {
        /// Notebook-relative Markdown content path of the created page.
        relative_path: PathBuf,
    },
    /// No initial page was opened; the shell should keep its normal placeholder.
    None,
}

/// Advisory notice produced while resolving the initial page.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InitialPageNotice {
    /// `cartapacio.toml` could not be read or parsed.
    InvalidConfiguration,
    /// A configured `initial_page` was missing, unreadable, or not a page.
    ConfiguredPageUnavailable,
    /// Creating the missing namesake page failed.
    CreateFailed,
}

/// Result of planning the initial page for one notebook activation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InitialPagePlan {
    /// Page action for the shell to carry out.
    pub target: InitialPageTarget,
    /// Tail messages for non-disruptive feedback in display order.
    pub notices: Vec<InitialPageNotice>,
}

/// Plans and prepares the initial page for an active notebook.
///
/// A valid readable configured `initial_page` takes precedence. Otherwise a
/// namesake page opens if present; if absent, a new namesake page is created in
/// the notebook root with its leading title heading. Configuration and creation
/// warnings are returned alongside the chosen action.
#[must_use]
pub fn prepare_initial_page(
    notebook: &Notebook,
    notebook_name: &str,
    now: DateTime<FixedOffset>,
) -> InitialPagePlan {
    let mut notices = Vec::new();
    match load_config(&notebook.root) {
        Ok(config) => {
            if let Some(configured) = config.initial_page() {
                if let Some((content_path, draft)) = configured_page(notebook, configured) {
                    return InitialPagePlan {
                        target: InitialPageTarget::Open {
                            content_path,
                            draft,
                        },
                        notices,
                    };
                }
                notices.push(InitialPageNotice::ConfiguredPageUnavailable);
            }
        }
        Err(_) => notices.push(InitialPageNotice::InvalidConfiguration),
    }

    if let Some(base) = notebook.initial_page_base() {
        let page = notebook.find_page(&base);
        let draft = page.is_some_and(|page| !page.has_content_file);
        let content_path = notebook.root.join(page_content_path(&base));
        return InitialPagePlan {
            target: InitialPageTarget::Open {
                content_path,
                draft,
            },
            notices,
        };
    }

    if notebook_name.is_empty() {
        return InitialPagePlan {
            target: InitialPageTarget::None,
            notices,
        };
    }

    if let Ok(relative_path) =
        create_note(&notebook.root, std::path::Path::new(""), notebook_name, now)
    {
        InitialPagePlan {
            target: InitialPageTarget::Created { relative_path },
            notices,
        }
    } else {
        notices.push(InitialPageNotice::CreateFailed);
        InitialPagePlan {
            target: InitialPageTarget::None,
            notices,
        }
    }
}

/// Resolves a configured page to an existing readable content path or draft.
fn configured_page(notebook: &Notebook, configured: &std::path::Path) -> Option<(PathBuf, bool)> {
    let base = page_base_from_content(configured)?;
    let page = notebook.find_page(&base)?;
    let content_path = notebook.root.join(page.content_path());
    if page.has_content_file && load_note(&content_path).is_err() {
        return None;
    }
    Some((content_path, !page.has_content_file))
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};

    use chrono::{DateTime, FixedOffset};

    use super::{InitialPageNotice, InitialPageTarget, prepare_initial_page};
    use crate::note::load_note;
    use crate::notebook::{Notebook, scan_notebook};
    use crate::test_support::TempDir;

    fn timestamp(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).expect("valid timestamp")
    }

    fn create_root(temp: &TempDir, name: &str) -> PathBuf {
        let root = temp.path().join(name);
        fs::create_dir_all(&root).expect("create notebook root");
        root
    }

    fn scan(root: &Path) -> Notebook {
        scan_notebook(root).expect("scan notebook")
    }

    #[test]
    fn existing_and_slugged_namesake_pages_open_in_read_view() {
        let exact_temp = TempDir::new("initial-exact");
        let exact_root = create_root(&exact_temp, "Notes");
        fs::write(exact_root.join("Notes.md"), "# Notes\n").unwrap();
        let exact = scan(&exact_root);
        let plan = prepare_initial_page(&exact, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: exact.root.join("Notes.md"),
                draft: false,
            }
        );

        let slug_temp = TempDir::new("initial-slug");
        let slug_root = create_root(&slug_temp, "My Notebook");
        fs::write(slug_root.join("my-notebook.md"), "# Home\n").unwrap();
        let slug = scan(&slug_root);
        let plan =
            prepare_initial_page(&slug, "My Notebook", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: slug.root.join("my-notebook.md"),
                draft: false,
            }
        );
    }

    #[test]
    fn missing_namesake_page_is_created_with_title_heading() {
        let temp = TempDir::new("initial-create");
        let root = create_root(&temp, "Notes");
        fs::write(root.join("Other.md"), "# Other\n").unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Created {
                relative_path: PathBuf::from("notes.md"),
            }
        );
        let note = load_note(&root.join("notes.md")).expect("created note loads");
        assert_eq!(note.title, "Notes");
        assert_eq!(note.body, "# Notes\n");
    }

    #[test]
    fn implicit_namesake_page_opens_as_draft_without_creating_file() {
        let temp = TempDir::new("initial-implicit");
        let root = create_root(&temp, "Archive");
        fs::create_dir_all(root.join("Archive")).unwrap();
        let notebook = scan(&root);
        let plan =
            prepare_initial_page(&notebook, "Archive", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        let content_path = root.join("Archive.md");
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: content_path.clone(),
                draft: true,
            }
        );
        assert!(!content_path.exists());
    }

    #[test]
    fn malformed_namesake_page_opens_error_target_without_duplicate() {
        let temp = TempDir::new("initial-malformed");
        let root = create_root(&temp, "Notes");
        fs::write(root.join("Notes.md"), "---\nbroken: [\n---\n").unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("Notes.md"),
                draft: false,
            }
        );
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    }

    #[test]
    fn restored_notebook_reuses_existing_initial_page_after_creation() {
        let temp = TempDir::new("initial-restore");
        let root = create_root(&temp, "Notes");
        fs::write(root.join("Other.md"), "# Other\n").unwrap();
        let now = timestamp("2026-12-16T00:00:00+00:00");
        let first = prepare_initial_page(&scan(&root), "Notes", now);
        assert!(matches!(first.target, InitialPageTarget::Created { .. }));

        let restored = prepare_initial_page(&scan(&root), "Notes", now);
        assert_eq!(restored.notices, Vec::new());
        assert_eq!(
            restored.target,
            InitialPageTarget::Open {
                content_path: scan(&root).root.join("notes.md"),
                draft: false,
            }
        );
    }

    #[test]
    fn configured_initial_page_overrides_namesake_page() {
        let temp = TempDir::new("initial-config");
        let root = create_root(&temp, "Notes");
        fs::write(root.join("Notes.md"), "# Namesake\n").unwrap();
        fs::write(root.join("home.md"), "# Home\n").unwrap();
        fs::write(root.join("cartapacio.toml"), "initial_page = \"home.md\"\n").unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("home.md"),
                draft: false,
            }
        );
    }

    #[test]
    fn configured_implicit_initial_page_opens_as_draft() {
        let temp = TempDir::new("initial-config-implicit");
        let root = create_root(&temp, "Notes");
        fs::create_dir_all(root.join("Archive")).unwrap();
        fs::write(root.join("cartapacio.toml"), "initial_page = \"Archive\"\n").unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("Archive.md"),
                draft: true,
            }
        );
    }

    #[test]
    fn invalid_or_unavailable_configuration_falls_back_with_notice() {
        let missing_temp = TempDir::new("initial-config-missing");
        let missing_root = create_root(&missing_temp, "Notes");
        fs::write(missing_root.join("Notes.md"), "# Notes\n").unwrap();
        fs::write(
            missing_root.join("cartapacio.toml"),
            "initial_page = \"missing.md\"\n",
        )
        .unwrap();
        let missing_notebook = scan(&missing_root);
        let missing = prepare_initial_page(
            &missing_notebook,
            "Notes",
            timestamp("2026-12-16T00:00:00+00:00"),
        );
        assert_eq!(
            missing.notices,
            vec![InitialPageNotice::ConfiguredPageUnavailable]
        );
        assert_eq!(
            missing.target,
            InitialPageTarget::Open {
                content_path: missing_notebook.root.join("Notes.md"),
                draft: false,
            }
        );

        let invalid_temp = TempDir::new("initial-config-invalid");
        let invalid_root = create_root(&invalid_temp, "Notes");
        fs::write(invalid_root.join("Notes.md"), "# Notes\n").unwrap();
        fs::write(invalid_root.join("cartapacio.toml"), "initial_page = [\n").unwrap();
        let invalid_notebook = scan(&invalid_root);
        let invalid = prepare_initial_page(
            &invalid_notebook,
            "Notes",
            timestamp("2026-12-16T00:00:00+00:00"),
        );
        assert_eq!(
            invalid.notices,
            vec![InitialPageNotice::InvalidConfiguration]
        );
        assert_eq!(
            invalid.target,
            InitialPageTarget::Open {
                content_path: invalid_notebook.root.join("Notes.md"),
                draft: false,
            }
        );
        assert_eq!(
            fs::read_to_string(invalid_root.join("cartapacio.toml")).unwrap(),
            "initial_page = [\n"
        );
    }
}
