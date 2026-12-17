use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use super::{
    CONFIG_FILE_NAME, ConfigDiagnostic, ConfigEdit, ConfigPathProblem, ConfigProblem,
    NotebookConfig, NotebookConfigError, config_path, create_default_config, load_config,
    parse_config, update_config,
};
use crate::notebook::links::{LinkError, LinkTarget, resolve_link_with_ignored};
use crate::notebook::{scan_notebook, scan_notebook_with_ignored};
use crate::test_support::TempDir;

#[test]
fn parse_config_reads_all_supported_settings_and_ignores_unknown_keys() {
    let loaded = parse_config(
        r#"
unknown_setting = true
initial_page = "./Projects/Inicio"
ignored_folders = ["Archive", "Projects/Drafts", "./Archive"]
[journal]
folder = "Diario"
unknown_journal = 1
[page]
template = "Templates/Page"
unknown_page = true
[capabilities]
mermaid = false
math = true
[plugins]
tasks-explorer = false
"#,
    )
    .expect("valid configuration");
    assert!(loaded.is_clean());
    let config = loaded.config;
    assert_eq!(config.initial_page(), Some(Path::new("Projects/Inicio.md")));
    assert_eq!(
        config.ignored_folders(),
        &[PathBuf::from("Archive"), PathBuf::from("Projects/Drafts")]
    );
    assert_eq!(config.journal_folder(), Some(Path::new("Diario")));
    assert_eq!(config.page_template(), Some(Path::new("Templates/Page.md")));
    assert_eq!(config.capability_override("mermaid"), Some(false));
    assert_eq!(config.capability_override("math"), Some(true));
    assert_eq!(config.plugin_override("tasks-explorer"), Some(false));
}

#[test]
fn parse_config_reports_per_key_diagnostics_and_keeps_valid_settings() {
    let loaded = parse_config(
        r#"
initial_page = "home.md"
ignored_folders = ["Archive", "/absolute", "../escape", 42]
[journal]
folder = 3
[page]
template = "template.txt"
[capabilities]
mermaid = "yes"
math = false
"#,
    )
    .expect("valid TOML");
    assert_eq!(loaded.config.initial_page(), Some(Path::new("home.md")));
    assert_eq!(loaded.config.ignored_folders(), &[PathBuf::from("Archive")]);
    assert_eq!(loaded.config.journal_folder(), None);
    assert_eq!(loaded.config.page_template(), None);
    assert_eq!(loaded.config.capability_override("mermaid"), None);
    assert_eq!(loaded.config.capability_override("math"), Some(false));
    let keys: Vec<&str> = loaded
        .diagnostics
        .iter()
        .map(|diagnostic| diagnostic.key.as_str())
        .collect();
    assert_eq!(
        keys,
        vec![
            "ignored_folders",
            "ignored_folders",
            "ignored_folders",
            "journal.folder",
            "page.template",
            "capabilities.mermaid",
        ]
    );
    assert_eq!(
        loaded.diagnostics[0],
        ConfigDiagnostic {
            key: "ignored_folders".to_owned(),
            problem: ConfigProblem::FolderEntryInvalidPath {
                position: 2,
                problem: ConfigPathProblem::Absolute,
            },
        }
    );
    assert_eq!(
        loaded.diagnostics[0].message(),
        "Notebook configuration: invalid `ignored_folders` entry 2: path must be relative to the notebook root"
    );
}

#[test]
fn parse_config_handles_wrong_section_types_and_malformed_toml() {
    let loaded = parse_config(
        r#"
ignored_folders = "Archive"
initial_page = 3
journal = "Diario"
page = []
capabilities = true
plugins = 5
"#,
    )
    .expect("valid TOML with invalid values");
    assert_eq!(loaded.config, NotebookConfig::default());
    assert_eq!(loaded.diagnostics.len(), 6);

    assert!(matches!(
        parse_config("not valid toml").expect_err("malformed TOML"),
        NotebookConfigError::Parse { .. }
    ));
}

#[test]
fn invalid_paths_are_rejected_individually() {
    for contents in [
        "initial_page = \"\"\n",
        "initial_page = \"   \"\n",
        "initial_page = \"/absolute/home.md\"\n",
        "initial_page = \"../escape.md\"\n",
        "initial_page = \"Projects/../escape.md\"\n",
        "initial_page = \"home.txt\"\n",
        "initial_page = \".hidden/home.md\"\n",
    ] {
        let loaded = parse_config(contents).expect("valid TOML");
        assert_eq!(loaded.config.initial_page(), None, "for {contents:?}");
        assert_eq!(loaded.diagnostics.len(), 1, "for {contents:?}");
        assert_eq!(loaded.diagnostics[0].key, "initial_page");
    }
    for contents in [
        "[journal]\nfolder = \"\"\n",
        "[journal]\nfolder = \"/absolute\"\n",
        "[journal]\nfolder = \"../escape\"\n",
        "[journal]\nfolder = \".hidden\"\n",
        "[page]\ntemplate = \"/absolute.md\"\n",
        "[page]\ntemplate = \"../escape.md\"\n",
    ] {
        let loaded = parse_config(contents).expect("valid TOML");
        assert_eq!(loaded.diagnostics.len(), 1, "for {contents:?}");
    }
}

#[test]
fn configured_paths_inside_ignored_folders_are_rejected_with_warnings() {
    let loaded = parse_config(
        r#"
initial_page = "Archive/Start"
ignored_folders = ["Archive"]
[journal]
folder = "Archive/Journal"
[page]
template = "Archive/Template.md"
"#,
    )
    .expect("valid TOML");
    assert_eq!(loaded.config.initial_page(), None);
    assert_eq!(loaded.config.journal_folder(), None);
    assert_eq!(loaded.config.page_template(), None);
    assert_eq!(
        loaded
            .diagnostics
            .iter()
            .map(|diagnostic| diagnostic.key.as_str())
            .collect::<Vec<_>>(),
        vec!["initial_page", "journal.folder", "page.template"]
    );
    assert!(
        loaded
            .diagnostics
            .iter()
            .all(|diagnostic| diagnostic.message().contains("inside an ignored folder"))
    );
}

#[test]
fn sibling_page_of_ignored_folder_conflicts_with_configured_settings() {
    let loaded = parse_config(
        r#"
initial_page = "Archive"
ignored_folders = ["Archive"]
[page]
template = "Archive"
"#,
    )
    .expect("valid TOML");
    assert_eq!(loaded.config.initial_page(), None);
    assert_eq!(loaded.config.page_template(), None);
    assert_eq!(loaded.diagnostics.len(), 2);
}

#[test]
fn load_config_handles_missing_present_and_unreadable_files() {
    let temp = TempDir::new("notebook-config-load");
    assert_eq!(
        load_config(temp.path()).expect("missing config defaults"),
        super::NotebookConfigLoad::default()
    );
    temp.write(
        "home.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Home\n---\n# Home\n",
    );
    temp.write(CONFIG_FILE_NAME, "initial_page = \"home\"\n");
    let loaded = load_config(temp.path()).expect("valid config");
    assert_eq!(loaded.config.initial_page(), Some(Path::new("home.md")));
    assert!(!config_path(temp.path()).is_dir());
    let notebook = scan_notebook(temp.path()).expect("scan succeeds");
    assert_eq!(notebook.pages.len(), 1);
    assert_eq!(notebook.pages[0].base_path, Path::new("home"));

    temp.write(
        CONFIG_FILE_NAME,
        "initial_page = \"home.md\"\nignored_folders = 3\n",
    );
    let partial = load_config(temp.path()).expect("valid TOML");
    assert_eq!(partial.config.initial_page(), Some(Path::new("home.md")));
    assert_eq!(partial.diagnostics.len(), 1);

    temp.write(CONFIG_FILE_NAME, "initial_page = [\n");
    assert!(matches!(
        load_config(temp.path()).expect_err("malformed TOML"),
        NotebookConfigError::Parse { .. }
    ));
    assert_eq!(
        fs::read_to_string(config_path(temp.path())).unwrap(),
        "initial_page = [\n"
    );
}

#[test]
fn default_config_has_explicit_own_settings_and_commented_inherited_examples() {
    let temp = TempDir::new("notebook-config-create");
    assert_eq!(config_path(temp.path()), temp.path().join(CONFIG_FILE_NAME));
    assert!(
        create_default_config(temp.path()).expect("create default config"),
        "first call should create the file"
    );
    let initial = fs::read_to_string(config_path(temp.path())).expect("read template");
    let loaded = parse_config(&initial).expect("default template parses");
    assert!(loaded.is_clean());
    assert_eq!(loaded.config.ignored_folders(), &[] as &[PathBuf]);
    assert_eq!(loaded.config.journal_folder(), Some(Path::new("Journal")));
    assert_eq!(loaded.config.capability_overrides().len(), 0);
    assert_eq!(loaded.config.plugin_overrides().len(), 0);
    assert!(initial.contains("[journal]\nfolder = \"Journal\""));
    assert!(initial.contains("ignored_folders = []"));
    assert!(initial.contains("# initial_page = \"home.md\""));
    assert!(initial.contains("# template = \"Templates/Page.md\""));
    assert!(initial.contains("# mermaid = false"));
    assert!(initial.contains("# tasks-explorer = false"));

    temp.write(CONFIG_FILE_NAME, "initial_page = \"start.md\"\n");
    assert!(
        !create_default_config(temp.path()).expect("preserve existing config"),
        "second call must not overwrite the file"
    );
    assert_eq!(
        fs::read_to_string(config_path(temp.path())).unwrap(),
        "initial_page = \"start.md\"\n"
    );
}

#[test]
fn create_default_config_reports_write_errors() {
    let temp = TempDir::new("notebook-config-error");
    let missing_root = temp.path().join("missing");
    assert!(matches!(
        create_default_config(&missing_root).expect_err("missing root fails"),
        NotebookConfigError::Write { .. }
    ));
}

#[test]
fn update_config_preserves_comments_formatting_unknown_keys_and_unrelated_settings() {
    let temp = TempDir::new("notebook-config-update-format");
    let original = "\
# top comment\n\
initial_page = \"home.md\" # inline\n\
custom_key = [1, 2, 3]\n\
ignored_folders = [\"Archive\"]\n\
\n\
[journal] # journal comment\n\
folder = \"Diario\"\n\
custom_journal = \"keep\"\n\
";
    temp.write(CONFIG_FILE_NAME, original);
    let loaded = update_config(
        temp.path(),
        &ConfigEdit::SetCapabilityOverride {
            id: "mermaid".to_owned(),
            enabled: false,
        },
    )
    .expect("update succeeds");
    assert_eq!(loaded.config.capability_override("mermaid"), Some(false));
    let updated = fs::read_to_string(config_path(temp.path())).unwrap();
    assert!(updated.contains("# top comment"));
    assert!(updated.contains("initial_page = \"home.md\" # inline"));
    assert!(updated.contains("custom_key = [1, 2, 3]"));
    assert!(updated.contains("ignored_folders = [\"Archive\"]"));
    assert!(updated.contains("[journal] # journal comment"));
    assert!(updated.contains("folder = \"Diario\""));
    assert!(updated.contains("custom_journal = \"keep\""));
    assert!(updated.contains("[capabilities]"));
    assert!(updated.contains("mermaid = false"));

    let removed = update_config(
        temp.path(),
        &ConfigEdit::RemoveCapabilityOverride {
            id: "mermaid".to_owned(),
        },
    )
    .expect("remove succeeds");
    assert_eq!(removed.config.capability_override("mermaid"), None);
    let after = fs::read_to_string(config_path(temp.path())).unwrap();
    assert!(!after.contains("mermaid = false"));
    assert!(after.contains("# top comment"));
    assert!(after.contains("custom_key = [1, 2, 3]"));
}

#[test]
fn update_config_edits_own_settings_and_ignored_folders() {
    let temp = TempDir::new("notebook-config-update-settings");
    temp.write(
        CONFIG_FILE_NAME,
        "ignored_folders = [\"Archive\"]\n# keep\n",
    );
    let loaded = update_config(
        temp.path(),
        &ConfigEdit::AddIgnoredFolder("Projects/Drafts".to_owned()),
    )
    .unwrap();
    assert_eq!(
        loaded.config.ignored_folders(),
        &[PathBuf::from("Archive"), PathBuf::from("Projects/Drafts")]
    );
    let duplicate = update_config(
        temp.path(),
        &ConfigEdit::AddIgnoredFolder("./Projects/Drafts".to_owned()),
    )
    .unwrap();
    assert_eq!(duplicate.config.ignored_folders().len(), 2);
    let removed = update_config(
        temp.path(),
        &ConfigEdit::RemoveIgnoredFolder("Archive".to_owned()),
    )
    .unwrap();
    assert_eq!(
        removed.config.ignored_folders(),
        &[PathBuf::from("Projects/Drafts")]
    );

    let journal = update_config(
        temp.path(),
        &ConfigEdit::SetJournalFolder(Some("Diario".to_owned())),
    )
    .unwrap();
    assert_eq!(journal.config.journal_folder(), Some(Path::new("Diario")));
    let template = update_config(
        temp.path(),
        &ConfigEdit::SetPageTemplate(Some("Templates/Page".to_owned())),
    )
    .unwrap();
    assert_eq!(
        template.config.page_template(),
        Some(Path::new("Templates/Page.md"))
    );
    let initial = update_config(
        temp.path(),
        &ConfigEdit::SetInitialPage(Some("Home".to_owned())),
    )
    .unwrap();
    assert_eq!(initial.config.initial_page(), Some(Path::new("Home.md")));

    let cleared = update_config(temp.path(), &ConfigEdit::SetPageTemplate(None)).unwrap();
    assert_eq!(cleared.config.page_template(), None);
    let cleared_journal = update_config(temp.path(), &ConfigEdit::SetJournalFolder(None)).unwrap();
    assert_eq!(cleared_journal.config.journal_folder(), None);
    let text = fs::read_to_string(config_path(temp.path())).unwrap();
    assert!(text.contains("# keep"));
}

#[test]
fn update_config_creates_config_only_for_explicit_changes_and_preserves_existing_file() {
    let temp = TempDir::new("notebook-config-update-create");
    assert_eq!(
        update_config(temp.path(), &ConfigEdit::SetPageTemplate(None)).unwrap(),
        super::NotebookConfigLoad::default()
    );
    assert!(!config_path(temp.path()).exists());

    let loaded = update_config(
        temp.path(),
        &ConfigEdit::SetCapabilityOverride {
            id: "mermaid".to_owned(),
            enabled: true,
        },
    )
    .unwrap();
    assert_eq!(loaded.config.capability_override("mermaid"), Some(true));
    let created = fs::read_to_string(config_path(temp.path())).unwrap();
    assert!(created.contains("[journal]\nfolder = \"Journal\""));
    assert!(created.contains("ignored_folders = []"));
    assert!(created.contains("# initial_page = \"home.md\""));
}

#[test]
fn update_config_rejects_conflicts_and_invalid_values_without_writing() {
    let temp = TempDir::new("notebook-config-update-invalid");
    let original = "ignored_folders = [\"Archive\"]\n";
    temp.write(CONFIG_FILE_NAME, original);
    for (edit, key) in [
        (
            ConfigEdit::SetJournalFolder(Some("Archive/Diario".to_owned())),
            "journal.folder",
        ),
        (
            ConfigEdit::SetPageTemplate(Some("Archive/Template.md".to_owned())),
            "page.template",
        ),
        (
            ConfigEdit::SetInitialPage(Some("Archive/Start".to_owned())),
            "initial_page",
        ),
        (
            ConfigEdit::SetJournalFolder(Some("../outside".to_owned())),
            "journal.folder",
        ),
    ] {
        let error = update_config(temp.path(), &edit).expect_err("invalid edit rejected");
        assert!(
            matches!(&error, NotebookConfigError::InvalidValue { key: actual, .. } if actual == key),
            "expected key {key}, got {error:?}"
        );
        assert_eq!(
            fs::read_to_string(config_path(temp.path())).unwrap(),
            original
        );
    }
}

#[test]
fn failed_update_write_leaves_existing_file_unchanged() {
    let temp = TempDir::new("notebook-config-update-write-fail");
    let original = "# keep me\n";
    temp.write(CONFIG_FILE_NAME, original);
    fs::set_permissions(temp.path(), fs::Permissions::from_mode(0o555)).unwrap();
    let result = update_config(
        temp.path(),
        &ConfigEdit::SetCapabilityOverride {
            id: "mermaid".to_owned(),
            enabled: false,
        },
    );
    fs::set_permissions(temp.path(), fs::Permissions::from_mode(0o755)).unwrap();
    assert!(matches!(
        result.expect_err("write fails in read-only folder"),
        NotebookConfigError::Write { .. }
    ));
    assert_eq!(
        fs::read_to_string(config_path(temp.path())).unwrap(),
        original
    );
    let entries: Vec<_> = fs::read_dir(temp.path()).unwrap().collect();
    assert_eq!(entries.len(), 1);
}

#[test]
fn scanning_excludes_ignored_folders_sibling_content_and_subtrees() {
    let temp = TempDir::new("notebook-scan-ignored");
    temp.write(
        "Home.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Home\n---\n# Home\n",
    );
    temp.write(
        "Archive.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Archive\n---\n# Archive\n",
    );
    temp.write(
        "Archive/Old.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Old\n---\n# Old\n",
    );
    temp.write(
        "Archive/Deep/Note.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Note\n---\n# Note\n",
    );
    temp.write(
        "Projects/Plan.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Plan\n---\n# Plan\n",
    );
    temp.write(
        "Projects/Drafts.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Drafts\n---\n# Drafts\n",
    );
    temp.write(
        "Projects/Drafts/Work.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Work\n---\n# Work\n",
    );
    temp.write(
        "Projects/Drafts/Deep/Idea.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Idea\n---\n# Idea\n",
    );
    let ignored = [PathBuf::from("Archive"), PathBuf::from("Projects/Drafts")];
    let notebook = scan_notebook_with_ignored(temp.path(), &ignored).expect("scan succeeds");
    assert_eq!(notebook.root, temp.path().canonicalize().unwrap());
    let top: Vec<&Path> = notebook
        .pages
        .iter()
        .map(|page| page.base_path.as_path())
        .collect();
    assert_eq!(top, vec![Path::new("Home"), Path::new("Projects")]);
    let projects = &notebook.pages[1];
    let subpages: Vec<&Path> = projects
        .subpages
        .iter()
        .map(|page| page.base_path.as_path())
        .collect();
    assert_eq!(subpages, vec![Path::new("Projects/Plan")]);
    assert!(temp.path().join("Archive.md").is_file());
    assert!(temp.path().join("Archive/Old.md").is_file());
    assert!(temp.path().join("Archive/Deep/Note.md").is_file());
    assert!(temp.path().join("Projects/Drafts.md").is_file());
    assert!(temp.path().join("Projects/Drafts/Work.md").is_file());
    assert!(temp.path().join("Projects/Drafts/Deep/Idea.md").is_file());
}

#[test]
fn links_to_ignored_pages_report_missing() {
    let temp = TempDir::new("notebook-links-ignored");
    temp.write(
        "Home.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Home\n---\n# Home\n",
    );
    temp.write(
        "Archive.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Archive\n---\n# Archive\n",
    );
    temp.write(
        "Archive/Page.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Page\n---\n# Page\n",
    );
    temp.write(
        "Visible.md",
        "---\nmime: application/x-cartapacio-note\ntitle: Visible\n---\n# Visible\n",
    );
    let ignored = [PathBuf::from("Archive")];
    assert!(matches!(
        resolve_link_with_ignored(
            temp.path(),
            Path::new("Home.md"),
            "Archive/Page.md",
            &ignored
        ),
        Err(LinkError::Missing)
    ));
    assert!(matches!(
        resolve_link_with_ignored(temp.path(), Path::new("Home.md"), "Archive.md", &ignored),
        Err(LinkError::Missing)
    ));
    assert_eq!(
        resolve_link_with_ignored(temp.path(), Path::new("Home.md"), "Visible.md", &ignored)
            .unwrap(),
        LinkTarget::Internal {
            relative_path: PathBuf::from("Visible.md"),
        }
    );
}

#[test]
fn update_config_reports_malformed_existing_file_without_writing() {
    let temp = TempDir::new("notebook-config-update-malformed");
    let original = "initial_page = [\n# keep\n";
    temp.write(CONFIG_FILE_NAME, original);
    assert!(matches!(
        update_config(
            temp.path(),
            &ConfigEdit::SetPluginOverride {
                id: "tasks-explorer".to_owned(),
                enabled: false,
            }
        )
        .expect_err("malformed file cannot be updated"),
        NotebookConfigError::Parse { .. }
    ));
    assert_eq!(
        fs::read_to_string(config_path(temp.path())).unwrap(),
        original
    );
}
