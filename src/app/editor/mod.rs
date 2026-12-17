//! Edit-view source styling adapter and link activation.
//!
//! This module connects the UI-independent [`cartapacio::document::source`]
//! model to the GTK editor buffer with semantic `GtkTextTag`s, idle restyling,
//! and capture-phase `Ctrl+Click` link activation.

pub(super) mod buffer;
pub(super) mod links;
pub(super) mod style;
#[cfg(test)]
mod tests;

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use gtk::glib;
use gtk4 as gtk;

use cartapacio::document::preview::AvailableLinks;
use cartapacio::document::source::{SourceDocument, build_source_document};

use super::ShellUi;
use super::pages::link_state_for;
use buffer::apply_source_document;
use style::EditorStyle;

/// Shared latest source document and coalesced restyle scheduler.
#[derive(Clone)]
pub(super) struct EditorSession {
    /// Inner state shared with queued idle callbacks.
    state: Rc<SessionState>,
}

impl Default for EditorSession {
    fn default() -> Self {
        Self {
            state: Rc::new(SessionState {
                document: RefCell::new(SourceDocument::default()),
                scheduled: Cell::new(false),
            }),
        }
    }
}

/// State shared by editor callbacks and one pending idle restyle.
struct SessionState {
    /// Most recently built source document for link hit-testing.
    document: RefCell<SourceDocument>,
    /// Whether an idle restyle callback is already queued.
    scheduled: Cell<bool>,
}

impl EditorSession {
    /// Creates an empty editor session.
    pub(super) fn new() -> Self {
        Self::default()
    }

    /// Borrows the latest source document for link hit-testing.
    pub(super) fn document(&self) -> std::cell::Ref<'_, SourceDocument> {
        self.state.document.borrow()
    }

    /// Stores the latest source document produced by a restyle pass.
    pub(super) fn set_document(&self, document: SourceDocument) {
        *self.state.document.borrow_mut() = document;
    }

    /// Queues one idle restyle, coalescing repeated requests until it runs.
    ///
    /// Returns `true` when a new idle callback was queued and `false` when one
    /// was already pending.
    pub(super) fn schedule_restyle<F>(&self, callback: F) -> bool
    where
        F: FnOnce() + 'static,
    {
        if !self.claim_restyle() {
            return false;
        }
        let session = self.clone();
        let _ = glib::idle_add_local_once(move || {
            session.finish_restyle();
            callback();
        });
        true
    }

    /// Marks a restyle as pending, returning false when one is already queued.
    pub(super) fn claim_restyle(&self) -> bool {
        !self.state.scheduled.replace(true)
    }

    /// Clears the pending flag after an idle restyle runs or in scheduler tests.
    pub(super) fn finish_restyle(&self) {
        self.state.scheduled.set(false);
    }
}

impl ShellUi {
    /// Resolves the active notebook root, note-relative path, and ignored folders.
    pub(super) fn link_resolution_context(
        &self,
    ) -> (Option<PathBuf>, Option<PathBuf>, Vec<PathBuf>) {
        let state = self.state.borrow();
        let root = state
            .notebook
            .as_ref()
            .map(|notebook| notebook.root.clone());
        let relative = state
            .selected_note
            .as_deref()
            .and_then(|path| {
                root.as_deref()
                    .and_then(|root| path.strip_prefix(root).ok())
            })
            .map(Path::to_path_buf);
        let ignored = state.notebook_settings.ignored_folders().to_vec();
        (root, relative, ignored)
    }

    /// Restyles the raw Markdown editor from its current buffer text.
    ///
    /// The pass rebuilds the pure source model with the shared link classifier,
    /// updates the session's link index, and reapplies managed tags without
    /// replacing buffer text or editing state.
    pub(super) fn restyle_editor(&self) {
        let text = self.current_body();
        let color_theme = self.state.borrow().preferences.color_theme();
        let style = EditorStyle::resolve(&self.editor_view, color_theme);
        let (link_root, link_note, ignored_folders) = self.link_resolution_context();
        let document = match (link_root.as_deref(), link_note.as_deref()) {
            (Some(root), Some(relative)) => {
                let resolver = |destination: &str| {
                    link_state_for(root, relative, &ignored_folders, destination)
                };
                build_source_document(&text, &resolver)
            }
            _ => build_source_document(&text, &AvailableLinks),
        };
        apply_source_document(&self.editor_view, &document, &style);
        self.editor_session.set_document(document);
    }

    /// Queues one coalesced idle editor restyle.
    pub(super) fn schedule_editor_restyle(&self) {
        let weak = self.self_weak.clone();
        self.editor_session.schedule_restyle(move || {
            if let Some(ui) = weak.upgrade() {
                ui.restyle_editor();
            }
        });
    }

    /// Refreshes editor tags for an open page after presentation changes.
    pub(super) fn refresh_editor_style_if_open(&self) {
        if self.state.borrow().note.is_some() {
            self.schedule_editor_restyle();
        }
    }
}
