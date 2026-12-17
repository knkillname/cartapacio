//! Resolution and preparation of the initial page opened with a notebook.
//!
//! This module owns the UI-independent decision between a configured initial
//! page, an existing namesake page, an implicit namesake draft, and creating a
//! missing namesake page. It accepts already-loaded configuration and
//! diagnostics so notebook activation loads `cartapacio.toml` once and maps
//! returned notices to concise toasts without duplicating file-system or
//! configuration logic.

use std::path::{Path, PathBuf};

use chrono::{DateTime, FixedOffset};

use crate::document::note::load_note;
use crate::i18n::tnf;
use crate::notebook::config::{ConfigDiagnostic, NotebookConfig, load_config};
use crate::notebook::settings::{PageTemplateResolution, load_configured_template};
use crate::notebook::{
    Notebook, create_note_with_template, page_base_from_content, page_content_path, slugify_title,
};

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
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InitialPageNotice {
    /// `cartapacio.toml` could not be read or parsed; all settings used defaults.
    InvalidConfiguration,
    /// One or more valid-TOML settings were invalid and ignored.
    ConfigurationWarning(String),
    /// A configured `initial_page` was missing, unreadable, or not a page.
    ConfiguredPageUnavailable,
    /// A configured page template was missing, unreadable, or hidden.
    TemplateUnavailable,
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
/// the notebook root with its leading title heading and any configured
/// template body. Configuration and creation warnings are returned alongside
/// the chosen action.
#[must_use]
pub fn prepare_initial_page(
    notebook: &Notebook,
    notebook_name: &str,
    now: DateTime<FixedOffset>,
) -> InitialPagePlan {
    if let Ok(loaded) = load_config(&notebook.root) {
        plan_initial_page(
            notebook,
            notebook_name,
            now,
            &loaded.config,
            &loaded.diagnostics,
        )
    } else {
        let mut plan = plan_initial_page(
            notebook,
            notebook_name,
            now,
            &NotebookConfig::default(),
            &[],
        );
        plan.notices
            .insert(0, InitialPageNotice::InvalidConfiguration);
        plan
    }
}

/// Plans the initial page using configuration loaded once by the shell.
///
/// Diagnostics are summarized into one concise configuration warning.
/// Unavailable configured pages fall back to the namesake flow with a warning,
/// and missing namesake creation applies a readable template body or warns and
/// falls back to heading-only creation.
#[must_use]
pub fn prepare_initial_page_with_config(
    notebook: &Notebook,
    notebook_name: &str,
    now: DateTime<FixedOffset>,
    config: &NotebookConfig,
    diagnostics: &[ConfigDiagnostic],
) -> InitialPagePlan {
    plan_initial_page(notebook, notebook_name, now, config, diagnostics)
}

/// Shared initial-page planner for preloaded configuration and diagnostics.
fn plan_initial_page(
    notebook: &Notebook,
    notebook_name: &str,
    now: DateTime<FixedOffset>,
    config: &NotebookConfig,
    diagnostics: &[ConfigDiagnostic],
) -> InitialPagePlan {
    let mut notices = Vec::new();
    if let Some(warning) = configuration_warning(diagnostics) {
        notices.push(InitialPageNotice::ConfigurationWarning(warning));
    }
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

    if namesake_creation_blocked(&notebook.root, notebook_name) {
        notices.push(InitialPageNotice::CreateFailed);
        return InitialPagePlan {
            target: InitialPageTarget::None,
            notices,
        };
    }

    let template_body = template_for_creation(&notebook.root, config, &mut notices);
    if let Ok(relative_path) = create_note_with_template(
        &notebook.root,
        Path::new(""),
        notebook_name,
        now,
        template_body.as_deref(),
    ) {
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

/// Reports whether a non-note entry already occupies a namesake creation path.
///
/// Both the exact notebook folder name and its slug are checked so a malformed
/// or plain Markdown sibling is never overwritten or duplicated by a newly
/// created initial page.
fn namesake_creation_blocked(root: &Path, notebook_name: &str) -> bool {
    let exact = format!("{notebook_name}.md");
    let slug = format!("{}.md", slugify_title(notebook_name));
    [exact, slug]
        .iter()
        .any(|name| root.join(name).symlink_metadata().is_ok())
}

/// Summarizes per-key diagnostics into one concise warning message.
fn configuration_warning(diagnostics: &[ConfigDiagnostic]) -> Option<String> {
    let first = diagnostics.first()?;
    if diagnostics.len() == 1 {
        Some(first.message())
    } else {
        let remaining = diagnostics.len() - 1;
        Some(tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            remaining as u64,
            &[&first.message(), &remaining],
        ))
    }
}

/// Resolves a readable configured template body or records an unavailable notice.
fn template_for_creation(
    root: &Path,
    config: &NotebookConfig,
    notices: &mut Vec<InitialPageNotice>,
) -> Option<String> {
    match load_configured_template(root, config) {
        PageTemplateResolution::NotConfigured => None,
        PageTemplateResolution::Body(body) => Some(body),
        PageTemplateResolution::Unavailable { .. } => {
            notices.push(InitialPageNotice::TemplateUnavailable);
            None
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

    use super::{
        InitialPageNotice, InitialPageTarget, configuration_warning, prepare_initial_page,
    };
    use crate::document::note::load_note;
    use crate::notebook::config::{ConfigDiagnostic, ConfigProblem};
    use crate::notebook::{Notebook, scan_notebook, scan_notebook_with_ignored};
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

    fn write_note(root: &Path, relative: &str, title: &str, body: &str) {
        let path = root.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(
            &path,
            format!("---\nmime: application/x-cartapacio-note\ntitle: {title}\n---\n{body}"),
        )
        .unwrap();
    }

    #[test]
    fn existing_and_slugged_namesake_pages_open_in_read_view() {
        let exact_temp = TempDir::new("initial-exact");
        let exact_root = create_root(&exact_temp, "Notes");
        write_note(&exact_root, "Notes.md", "Notes", "# Notes\n");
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
        write_note(&slug_root, "my-notebook.md", "Home", "# Home\n");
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
        write_note(&root, "Other.md", "Other", "# Other\n");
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
        write_note(&root, "Archive/Note.md", "Note", "# Note\n");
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
    fn malformed_namesake_page_is_not_overwritten_and_reports_failure() {
        let temp = TempDir::new("initial-malformed");
        let root = create_root(&temp, "Notes");
        let contents = "---\nbroken: [\n---\n";
        fs::write(root.join("Notes.md"), contents).unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, vec![InitialPageNotice::CreateFailed]);
        assert_eq!(plan.target, InitialPageTarget::None);
        assert_eq!(fs::read_to_string(root.join("Notes.md")).unwrap(), contents);
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    }

    #[test]
    fn plain_markdown_namesake_collision_is_rejected_without_overwriting() {
        let temp = TempDir::new("initial-plain-collision");
        let root = create_root(&temp, "Notes");
        let contents = "# Plain\n";
        fs::write(root.join("notes.md"), contents).unwrap();
        let notebook = scan(&root);
        assert!(!notebook.has_pages());
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, vec![InitialPageNotice::CreateFailed]);
        assert_eq!(plan.target, InitialPageTarget::None);
        assert_eq!(fs::read_to_string(root.join("notes.md")).unwrap(), contents);
    }

    #[test]
    fn restored_notebook_reuses_existing_initial_page_after_creation() {
        let temp = TempDir::new("initial-restore");
        let root = create_root(&temp, "Notes");
        write_note(&root, "Other.md", "Other", "# Other\n");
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
        write_note(&root, "Notes.md", "Namesake", "# Namesake\n");
        write_note(&root, "home.md", "Home", "# Home\n");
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
    fn configured_nested_initial_page_without_extension_opens() {
        let temp = TempDir::new("initial-config-nested");
        let root = create_root(&temp, "Notes");
        fs::create_dir_all(root.join("Projects")).unwrap();
        write_note(&root, "Projects/Inicio.md", "Inicio", "# Inicio\n");
        fs::write(
            root.join("cartapacio.toml"),
            "initial_page = \"Projects/Inicio\"\n",
        )
        .unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, Vec::new());
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("Projects/Inicio.md"),
                draft: false,
            }
        );
    }

    #[test]
    fn unreadable_configured_initial_page_falls_back_with_warning() {
        let temp = TempDir::new("initial-config-unreadable");
        let root = create_root(&temp, "Notes");
        write_note(&root, "Notes.md", "Namesake", "# Namesake\n");
        fs::write(root.join("home.md"), [0xff, 0xfe, 0x00]).unwrap();
        fs::write(root.join("cartapacio.toml"), "initial_page = \"home.md\"\n").unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(
            plan.notices,
            vec![InitialPageNotice::ConfiguredPageUnavailable]
        );
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("Notes.md"),
                draft: false,
            }
        );
        assert_eq!(fs::read(root.join("home.md")).unwrap(), [0xff, 0xfe, 0x00]);
    }

    #[test]
    fn configured_implicit_initial_page_opens_as_draft() {
        let temp = TempDir::new("initial-config-implicit");
        let root = create_root(&temp, "Notes");
        write_note(&root, "Archive/Note.md", "Note", "# Note\n");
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
    fn configured_initial_page_inside_ignored_folder_warns_and_uses_namesake() {
        let temp = TempDir::new("initial-config-ignored");
        let root = create_root(&temp, "Notes");
        write_note(&root, "Notes.md", "Namesake", "# Namesake\n");
        fs::create_dir_all(root.join("Archive")).unwrap();
        write_note(&root, "Archive/Start.md", "Start", "# Start\n");
        fs::write(
            root.join("cartapacio.toml"),
            "initial_page = \"Archive/Start\"\nignored_folders = [\"Archive\"]\n",
        )
        .unwrap();
        let notebook =
            scan_notebook_with_ignored(&root, &[PathBuf::from("Archive")]).expect("scan");
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices.len(), 1);
        match &plan.notices[0] {
            InitialPageNotice::ConfigurationWarning(message) => {
                assert!(message.contains("initial_page"));
                assert!(message.contains("inside an ignored folder"));
            }
            other => panic!("expected configuration warning, got {other:?}"),
        }
        assert_eq!(
            plan.target,
            InitialPageTarget::Open {
                content_path: notebook.root.join("Notes.md"),
                draft: false,
            }
        );
    }

    #[test]
    fn created_namesake_page_applies_template_body_without_front_matter() {
        let temp = TempDir::new("initial-template");
        let root = create_root(&temp, "Notes");
        fs::create_dir_all(root.join("Templates")).unwrap();
        fs::write(
            root.join("Templates/Page.md"),
            "---\nmime: application/x-cartapacio-note\ntitle: Template\ncustom: value\n---\n## Notes\n\nBody\n",
        )
        .unwrap();
        fs::write(
            root.join("cartapacio.toml"),
            "[page]\ntemplate = \"Templates/Page.md\"\n",
        )
        .unwrap();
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
        assert_eq!(note.body, "# Notes\n\n## Notes\n\nBody\n");
        assert!(!note.metadata.contains_key("custom"));
    }

    #[test]
    fn missing_template_warns_and_creates_heading_only_page() {
        let temp = TempDir::new("initial-template-missing");
        let root = create_root(&temp, "Notes");
        fs::write(
            root.join("cartapacio.toml"),
            "[page]\ntemplate = \"Templates/Missing.md\"\n",
        )
        .unwrap();
        let notebook = scan(&root);
        let plan = prepare_initial_page(&notebook, "Notes", timestamp("2026-12-16T00:00:00+00:00"));
        assert_eq!(plan.notices, vec![InitialPageNotice::TemplateUnavailable]);
        assert_eq!(
            plan.target,
            InitialPageTarget::Created {
                relative_path: PathBuf::from("notes.md"),
            }
        );
        let note = load_note(&root.join("notes.md")).expect("created note loads");
        assert_eq!(note.body, "# Notes\n");
    }

    #[test]
    fn configuration_warning_uses_plural_form_for_multiple_diagnostics() {
        let one = [ConfigDiagnostic {
            key: "initial_page".to_owned(),
            problem: ConfigProblem::ExpectedStringPath,
        }];
        assert_eq!(
            configuration_warning(&one),
            Some(
                "Notebook configuration: invalid `initial_page`: expected a string path".to_owned()
            )
        );
        let two = [
            ConfigDiagnostic {
                key: "initial_page".to_owned(),
                problem: ConfigProblem::ExpectedStringPath,
            },
            ConfigDiagnostic {
                key: "journal".to_owned(),
                problem: ConfigProblem::ExpectedTable,
            },
        ];
        let warning = configuration_warning(&two).expect("multiple diagnostics warn");
        assert!(warning.starts_with(
            "Notebook configuration: invalid `initial_page`: expected a string path (and 1 more)"
        ));
    }

    #[test]
    fn invalid_or_unavailable_configuration_falls_back_with_notice() {
        let missing_temp = TempDir::new("initial-config-missing");
        let missing_root = create_root(&missing_temp, "Notes");
        write_note(&missing_root, "Notes.md", "Notes", "# Notes\n");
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
        write_note(&invalid_root, "Notes.md", "Notes", "# Notes\n");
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
