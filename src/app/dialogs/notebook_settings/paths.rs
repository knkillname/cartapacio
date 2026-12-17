//! Within-notebook candidate discovery and subtitles for settings controls.
//!
//! Candidate lists keep choices inside visible notebook pages and folders and
//! filter out paths that would conflict with existing notebook settings.

use std::path::{Path, PathBuf};

use cartapacio::document::note::load_note;
use cartapacio::notebook::config::NotebookConfig;
use cartapacio::notebook::settings::NotebookSettings;
use cartapacio::notebook::{Notebook, Page, page_base_from_content};

use cartapacio::i18n::{t, tf};

use crate::app::{is_real_directory, is_regular_file};

/// Flattens pages depth-first for candidate pickers.
fn flatten_pages<'a>(pages: &'a [Page], collected: &mut Vec<&'a Page>) {
    for page in pages {
        collected.push(page);
        flatten_pages(&page.subpages, collected);
    }
}

/// Reports whether a relative path equals or lies inside a folder.
fn path_within(path: &Path, folder: &Path) -> bool {
    path == folder || path.starts_with(folder)
}

/// Reports whether a configured content path would be hidden by ignoring `folder`.
fn content_path_within_folder(content: &Path, folder: &Path) -> bool {
    let base = page_base_from_content(content).unwrap_or_else(|| content.to_path_buf());
    path_within(&base, folder) || path_within(content, folder)
}

/// Reports whether `folder` conflicts with another configured notebook path.
fn conflicts_with_configured_paths(
    folder: &Path,
    config: &NotebookConfig,
    settings: &NotebookSettings,
) -> bool {
    config
        .initial_page()
        .is_some_and(|path| content_path_within_folder(path, folder))
        || config
            .page_template()
            .is_some_and(|path| content_path_within_folder(path, folder))
        || path_within(settings.journal_folder(), folder)
}

/// Returns existing visible notebook folders suitable for the journal folder picker.
pub(super) fn journal_folder_candidates(
    notebook: &Notebook,
    settings: &NotebookSettings,
) -> Vec<PathBuf> {
    let mut pages = Vec::new();
    flatten_pages(&notebook.pages, &mut pages);
    pages
        .into_iter()
        .filter(|page| {
            is_real_directory(&notebook.root.join(&page.base_path))
                && !settings.hides_relative_path(&page.base_path)
        })
        .map(|page| page.base_path.clone())
        .collect()
}

/// Returns readable visible Markdown pages suitable for the template picker.
pub(super) fn template_page_candidates(
    notebook: &Notebook,
    settings: &NotebookSettings,
) -> Vec<PathBuf> {
    let mut pages = Vec::new();
    flatten_pages(&notebook.pages, &mut pages);
    pages
        .into_iter()
        .filter(|page| page.has_content_file)
        .map(Page::content_path)
        .filter(|relative| {
            if settings.hides_relative_path(relative) {
                return false;
            }
            let full = notebook.root.join(relative);
            is_regular_file(&full) && load_note(&full).is_ok()
        })
        .collect()
}

/// Returns existing visible folders that can be added without conflicting settings.
pub(super) fn ignored_folder_candidates(
    notebook: &Notebook,
    config: &NotebookConfig,
    settings: &NotebookSettings,
) -> Vec<PathBuf> {
    let mut pages = Vec::new();
    flatten_pages(&notebook.pages, &mut pages);
    pages
        .into_iter()
        .filter(|page| {
            let folder = &page.base_path;
            is_real_directory(&notebook.root.join(folder))
                && !settings.hides_relative_path(folder)
                && !conflicts_with_configured_paths(folder, config, settings)
        })
        .map(|page| page.base_path.clone())
        .collect()
}

/// Returns the subtitle describing the effective journal folder.
pub(super) fn journal_subtitle(config: &NotebookConfig, settings: &NotebookSettings) -> String {
    if config.journal_folder().is_some() {
        settings.journal_folder().display().to_string()
    } else {
        tf("%1$s (default)", &[&settings.journal_folder().display()])
    }
}

/// Returns the subtitle describing the configured page template.
pub(super) fn template_subtitle(config: &NotebookConfig) -> String {
    config.page_template().map_or_else(
        || t("None (heading only)"),
        |path| path.display().to_string(),
    )
}
