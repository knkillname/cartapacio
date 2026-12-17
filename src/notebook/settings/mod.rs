//! Effective per-notebook settings resolved from app preferences and config.
//!
//! App-wide [`RequestedPreferences`] remain the inherited base. Explicit
//! notebook capability and plugin overrides from `cartapacio.toml` win in that
//! notebook, unknown identifiers are ignored, and own settings resolve to
//! normalized paths with documented defaults. Resolution is UI-independent and
//! never mutates global preferences or notebook files.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::capabilities::{self, FeatureSet, RequestedPreferences};
use crate::document::note::load_note;
use crate::plugins::{self, ShellPluginSet};

use super::config::{
    DEFAULT_JOURNAL_FOLDER, NotebookConfig, content_path_is_ignored, folder_path_is_ignored,
};

/// Outcome of loading a notebook's configured page template body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PageTemplateResolution {
    /// No template is configured, so new pages contain only their title heading.
    NotConfigured,
    /// A readable template body was loaded without its front matter.
    Body(String),
    /// A template was configured but is missing, unreadable, or hidden.
    Unavailable {
        /// Configured notebook-relative template path.
        path: PathBuf,
    },
}

impl PageTemplateResolution {
    /// Returns the template body when one is available.
    #[must_use]
    pub fn body(&self) -> Option<&str> {
        match self {
            Self::Body(body) => Some(body),
            Self::NotConfigured | Self::Unavailable { .. } => None,
        }
    }

    /// Returns the configured path when a configured template could not be read.
    #[must_use]
    pub fn unavailable_path(&self) -> Option<&Path> {
        match self {
            Self::Unavailable { path } => Some(path.as_path()),
            Self::NotConfigured | Self::Body(_) => None,
        }
    }
}

/// Loads a page template configured in a notebook configuration.
///
/// This is the same resolution used by [`NotebookSettings::load_template`],
/// available without resolving app-wide preferences when only template loading
/// is needed (for example while planning the initial page).
///
/// # Examples
///
/// ```
/// use std::path::Path;
///
/// use cartapacio::notebook::config::parse_config;
/// use cartapacio::notebook::settings::{PageTemplateResolution, load_configured_template};
///
/// let root = std::env::temp_dir().join(format!(
///     "cartapacio-template-config-example-{}",
///     std::process::id()
/// ));
/// std::fs::create_dir_all(&root).unwrap();
/// std::fs::write(root.join("Template.md"), "---\nmime: application/x-cartapacio-note\ntitle: Template\n---\n## Notes\n").unwrap();
/// let config = parse_config("[page]\ntemplate = \"Template.md\"\n").unwrap().config;
/// assert_eq!(
///     load_configured_template(&root, &config),
///     PageTemplateResolution::Body("## Notes\n".to_owned())
/// );
/// let _ = std::fs::remove_dir_all(root);
/// ```
#[must_use]
pub fn load_configured_template(root: &Path, config: &NotebookConfig) -> PageTemplateResolution {
    resolve_template(root, config.page_template(), config.ignored_folders())
}

/// Resolves a validated template path against a notebook root and ignored list.
fn resolve_template(
    root: &Path,
    page_template: Option<&Path>,
    ignored_folders: &[PathBuf],
) -> PageTemplateResolution {
    let Some(relative) = page_template else {
        return PageTemplateResolution::NotConfigured;
    };
    if content_path_is_ignored(relative, ignored_folders) {
        return PageTemplateResolution::Unavailable {
            path: relative.to_path_buf(),
        };
    }
    let full_path = root.join(relative);
    let is_regular_file = fs::symlink_metadata(&full_path)
        .is_ok_and(|metadata| metadata.is_file() && !metadata.file_type().is_symlink());
    if !is_regular_file {
        return PageTemplateResolution::Unavailable {
            path: relative.to_path_buf(),
        };
    }
    load_note(&full_path).map_or_else(
        |_| PageTemplateResolution::Unavailable {
            path: relative.to_path_buf(),
        },
        |note| PageTemplateResolution::Body(note.body),
    )
}

/// Resolved effective behavior and settings for one active notebook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotebookSettings {
    effective_preferences: RequestedPreferences,
    initial_page: Option<PathBuf>,
    ignored_folders: Vec<PathBuf>,
    journal_folder: PathBuf,
    page_template: Option<PathBuf>,
    capability_overrides: BTreeSet<String>,
    plugin_overrides: BTreeSet<String>,
}

impl NotebookSettings {
    /// Resolves effective settings from app-wide preferences and notebook config.
    ///
    /// Known capability and plugin overrides are applied on top of a clone of
    /// `preferences`; unknown identifiers are ignored. Own notebook paths are
    /// preserved from the already validated configuration, with `Journal` as
    /// the effective journal folder default.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::path::Path;
    ///
    /// use cartapacio::capabilities::RequestedPreferences;
    /// use cartapacio::notebook::config::parse_config;
    /// use cartapacio::notebook::settings::NotebookSettings;
    ///
    /// let mut app_preferences = RequestedPreferences::default();
    /// assert!(app_preferences.set_requested("mermaid", true));
    /// let config = parse_config("[capabilities]\nmermaid = false\n").unwrap().config;
    /// let settings = NotebookSettings::resolve(&app_preferences, &config);
    /// assert!(!settings.features().is_active("mermaid"));
    /// assert!(settings.is_capability_overridden("mermaid"));
    /// assert!(app_preferences.is_requested("mermaid"));
    /// assert_eq!(settings.journal_folder(), Path::new("Journal"));
    /// ```
    #[must_use]
    pub fn resolve(preferences: &RequestedPreferences, config: &NotebookConfig) -> Self {
        let mut effective_preferences = preferences.clone();
        let mut capability_overrides = BTreeSet::new();
        for (id, enabled) in config.capability_overrides() {
            if capabilities::descriptor_for(id).is_some() {
                effective_preferences.set_requested(id, *enabled);
                capability_overrides.insert(id.clone());
            }
        }
        let mut plugin_overrides = BTreeSet::new();
        for (id, enabled) in config.plugin_overrides() {
            if plugins::descriptor_for(id).is_some() {
                effective_preferences.set_requested(id, *enabled);
                plugin_overrides.insert(id.clone());
            }
        }
        let journal_folder = config
            .journal_folder()
            .map_or_else(|| PathBuf::from(DEFAULT_JOURNAL_FOLDER), Path::to_path_buf);
        Self {
            effective_preferences,
            initial_page: config.initial_page().map(Path::to_path_buf),
            ignored_folders: config.ignored_folders().to_vec(),
            journal_folder,
            page_template: config.page_template().map(Path::to_path_buf),
            capability_overrides,
            plugin_overrides,
        }
    }

    /// Returns effective requested capability and plugin states after overrides.
    #[must_use]
    pub const fn effective_preferences(&self) -> &RequestedPreferences {
        &self.effective_preferences
    }

    /// Resolves active capabilities for this notebook's effective state.
    #[must_use]
    pub fn features(&self) -> FeatureSet {
        FeatureSet::from_requested(&self.effective_preferences)
    }

    /// Resolves active shell plugins for this notebook's effective state.
    #[must_use]
    pub fn plugins(&self) -> ShellPluginSet {
        ShellPluginSet::from_requested(&self.effective_preferences)
    }

    /// Returns whether a known capability is explicitly overridden by this notebook.
    #[must_use]
    pub fn is_capability_overridden(&self, id: &str) -> bool {
        self.capability_overrides.contains(id)
    }

    /// Returns whether a known shell plugin is explicitly overridden by this notebook.
    #[must_use]
    pub fn is_plugin_overridden(&self, id: &str) -> bool {
        self.plugin_overrides.contains(id)
    }

    /// Returns the effective requested state for one capability or plugin identifier.
    #[must_use]
    pub fn is_enabled(&self, id: &str) -> bool {
        self.effective_preferences.is_requested(id)
    }

    /// Returns the configured initial page after validation, if any.
    #[must_use]
    pub fn initial_page(&self) -> Option<&Path> {
        self.initial_page.as_deref()
    }

    /// Returns normalized ignored folders excluded from this notebook.
    #[must_use]
    pub fn ignored_folders(&self) -> &[PathBuf] {
        &self.ignored_folders
    }

    /// Returns the effective relative journal folder for this notebook.
    #[must_use]
    pub fn journal_folder(&self) -> &Path {
        &self.journal_folder
    }

    /// Returns the configured template page path after validation, if any.
    #[must_use]
    pub fn page_template(&self) -> Option<&Path> {
        self.page_template.as_deref()
    }

    /// Reports whether a notebook-relative path is hidden by an ignored folder.
    ///
    /// Both concrete folder paths and page content paths are checked, so
    /// `Archive.md` and `Archive/Page.md` are hidden when `Archive` is ignored.
    #[must_use]
    pub fn hides_relative_path(&self, relative_path: &Path) -> bool {
        content_path_is_ignored(relative_path, &self.ignored_folders)
            || folder_path_is_ignored(relative_path, &self.ignored_folders)
    }

    /// Loads the configured page template body, excluding its front matter.
    ///
    /// Missing, unreadable, symlinked, or ignored template pages resolve to
    /// [`PageTemplateResolution::Unavailable`] so callers can create a
    /// heading-only page and warn without failing creation.
    ///
    /// # Examples
    ///
    /// ```
    /// use std::path::Path;
    ///
    /// use cartapacio::capabilities::RequestedPreferences;
    /// use cartapacio::notebook::config::parse_config;
    /// use cartapacio::notebook::settings::{NotebookSettings, PageTemplateResolution};
    ///
    /// let root = std::env::temp_dir().join(format!(
    ///     "cartapacio-template-example-{}",
    ///     std::process::id()
    /// ));
    /// std::fs::create_dir_all(&root).unwrap();
    /// std::fs::write(
    ///     root.join("Template.md"),
    ///     "---\nmime: application/x-cartapacio-note\ntitle: Template\n---\n## Notes\n",
    /// )
    /// .unwrap();
    /// let config = parse_config("[page]\ntemplate = \"Template.md\"\n").unwrap().config;
    /// let settings = NotebookSettings::resolve(&RequestedPreferences::default(), &config);
    /// assert_eq!(
    ///     settings.load_template(&root),
    ///     PageTemplateResolution::Body("## Notes\n".to_owned())
    /// );
    /// let _ = std::fs::remove_dir_all(root);
    /// ```
    #[must_use]
    pub fn load_template(&self, root: &Path) -> PageTemplateResolution {
        resolve_template(root, self.page_template.as_deref(), &self.ignored_folders)
    }
}

#[cfg(test)]
mod tests;
