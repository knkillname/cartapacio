//! In-memory draft titles, safe path validation, and missing-link drafts.

use std::path::Path;

use libadwaita as adw;

use adw::prelude::*;

use chrono::Local;

use cartapacio::document::note::Note;
use cartapacio::i18n::t;
use cartapacio::notebook::page_base_from_content;

use super::super::{ShellUi, ViewMode};

/// Returns the displayed draft title for a pending directory-backed page.
#[must_use]
pub fn pending_draft_title(base_path: &Path) -> String {
    base_path
        .file_name()
        .map(|name| name.to_string_lossy().trim().to_owned())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| t("Untitled"))
}

/// Returns the draft title from a non-empty link label or destination file stem.
#[must_use]
pub fn missing_link_draft_title(label: Option<&str>, content_path: &Path) -> String {
    if let Some(label) = label.map(str::trim).filter(|label| !label.is_empty()) {
        return label.to_owned();
    }
    content_path
        .file_stem()
        .map(|stem| stem.to_string_lossy().trim().to_owned())
        .filter(|stem| !stem.is_empty())
        .unwrap_or_else(|| t("Untitled"))
}

/// Reports whether a source-less draft path is a safe relative `.md` path.
#[must_use]
pub fn draft_relative_path_is_safe(relative: &Path) -> bool {
    if relative.as_os_str().is_empty() || relative.is_absolute() {
        return false;
    }
    if relative.extension().and_then(|ext| ext.to_str()) != Some("md") {
        return false;
    }
    let mut has_normal = false;
    for component in relative.components() {
        match component {
            std::path::Component::Normal(name) => {
                if name.to_string_lossy().starts_with('.') {
                    return false;
                }
                has_normal = true;
            }
            _ => return false,
        }
    }
    has_normal
}

impl ShellUi {
    /// Opens a missing-link target as an in-memory Edit draft without writing files.
    pub(super) fn open_missing_link_draft(&self, path: &Path, label: Option<&str>) {
        let Some(base) = page_base_from_content(path) else {
            self.show_toast(&t("Couldn’t open page"));
            return;
        };
        let safe =
            self.notebook_root().is_some_and(|root| {
                path.strip_prefix(&root)
                    .is_ok_and(draft_relative_path_is_safe)
                    && !self.state.borrow().notebook_settings.hides_relative_path(
                        path.strip_prefix(&root).unwrap_or_else(|_| Path::new("")),
                    )
            });
        if !safe {
            self.show_toast(&t("Couldn’t open page"));
            return;
        }
        let title = missing_link_draft_title(label, path);
        let draft = Note::draft(&title, "", Local::now().fixed_offset());
        self.set_editor_text("");
        self.read_view.buffer().set_text("");
        self.set_title_widget(&title, Some(&base));
        self.window_title.set_subtitle(&title);
        self.hide_save_banner();
        self.set_note_state(path, Some(draft), true);
        self.content_stack.set_visible_child_name("note");
        self.enter_view_mode(ViewMode::Edit);
        self.state.borrow_mut().history.push(path.to_path_buf());
        self.state
            .borrow_mut()
            .sidebar_expansion
            .reveal_ancestors(&base);
        self.refresh_sidebar();
        self.sync_controls();
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::{missing_link_draft_title, pending_draft_title};

    #[test]
    fn draft_title_fallbacks_use_localized_untitled_title() {
        assert_eq!(pending_draft_title(Path::new("")), "Untitled");
        assert_eq!(missing_link_draft_title(None, Path::new("")), "Untitled");
    }
}
