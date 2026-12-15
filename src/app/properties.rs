//! Page properties dialog and tag editing flow.
//!
//! The dialog shows a tagged `Tags` field and read-only managed timestamps.
//! Tag changes persist through the shared save path while preserving unknown
//! metadata and refusing to overwrite unexpected `tags` shapes.

use std::cell::RefCell;
use std::io;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::note::{Note, NoteError, load_note, save_new_note_file, save_note};
use cartapacio::notebook::{page_content_path, page_display_title};

use super::{ShellUi, ViewMode, is_real_directory, is_regular_file, set_accessible_label};

/// A page targeted by the properties dialog, whether or not it is open in the editor.
#[derive(Clone)]
struct PropertiesTarget {
    /// Absolute path of the target page's `.md` content file.
    content_path: PathBuf,
    /// Loaded or in-memory note for the target page.
    note: Note,
    /// Whether the target is an implicit directory page without a content file.
    draft: bool,
    /// Whether this target is the currently open page in the shell.
    is_open: bool,
}

/// Control that should regain focus after the properties dialog closes.
#[derive(Clone)]
enum PropertiesFocus {
    /// Return to the open page's title field in Edit or its Read view in Read.
    OpenPage,
    /// Return to the originating sidebar page row (or the sidebar list).
    Sidebar(PathBuf),
}

/// Widgets and mutable tag state for one open properties dialog.
struct PropertiesUi {
    /// Shell used to persist tag changes through the page save path.
    shell: Rc<ShellUi>,
    /// Flow box holding tag token chips.
    tags_flow: gtk::FlowBox,
    /// Entry used to add a new tag.
    tag_entry: gtk::Entry,
    /// Inline error message shown when saving fails.
    error_label: gtk::Label,
    /// Read-only created timestamp row.
    created_row: adw::ActionRow,
    /// Read-only updated timestamp row.
    updated_row: adw::ActionRow,
    /// Authoritative tag list displayed by the current dialog.
    tags: Rc<RefCell<Vec<String>>>,
    /// Target page and current loaded state for persistence.
    target: RefCell<PropertiesTarget>,
}

impl PropertiesUi {
    /// Rebuilds tag chips with accessible remove buttons.
    fn rebuild(self: &Rc<Self>) {
        while let Some(child) = self.tags_flow.first_child() {
            self.tags_flow.remove(&child);
        }
        let tags = self.tags.borrow().clone();
        for tag in tags {
            let chip = gtk::Box::new(gtk::Orientation::Horizontal, 4);
            chip.add_css_class("card");
            let label = gtk::Label::new(Some(&tag));
            let remove = gtk::Button::from_icon_name("window-close-symbolic");
            remove.add_css_class("flat");
            remove.set_valign(gtk::Align::Center);
            let remove_label = format!("Remove tag {tag}");
            remove.set_tooltip_text(Some(&remove_label));
            set_accessible_label(&remove, &remove_label);
            chip.append(&label);
            chip.append(&remove);
            let tag_context = Rc::clone(self);
            remove.connect_clicked(move |_| tag_context.remove_tag(&tag));
            self.tags_flow.append(&chip);
        }
    }

    /// Removes a tag token and persists the new list.
    fn remove_tag(self: &Rc<Self>, tag: &str) {
        let new_tags: Vec<String> = self
            .tags
            .borrow()
            .iter()
            .filter(|existing| existing.as_str() != tag)
            .cloned()
            .collect();
        self.apply_tags(new_tags, false);
    }

    /// Adds comma-separated tags from the entry and persists the new list.
    fn add_tags(self: &Rc<Self>) {
        let raw = self.tag_entry.text().to_string();
        let mut new_tags = self.tags.borrow().clone();
        let mut changed = false;
        for candidate in raw.split(',').map(str::trim).filter(|tag| !tag.is_empty()) {
            if !new_tags.iter().any(|existing| existing == candidate) {
                new_tags.push(candidate.to_owned());
                changed = true;
            }
        }
        if !changed {
            if !raw.trim().is_empty() {
                self.tag_entry.set_text("");
            }
            return;
        }
        self.apply_tags(new_tags, true);
    }

    /// Saves a candidate tag list and updates the dialog on success.
    fn apply_tags(self: &Rc<Self>, new_tags: Vec<String>, clear_entry: bool) {
        let result = {
            let target = self.target.borrow();
            self.shell.save_properties_tags(&target, &new_tags)
        };
        match result {
            Ok(saved) => {
                {
                    let mut target = self.target.borrow_mut();
                    target.note = saved.clone();
                    target.draft = false;
                }
                *self.tags.borrow_mut() = new_tags;
                if clear_entry {
                    self.tag_entry.set_text("");
                }
                self.error_label.set_visible(false);
                self.created_row.set_subtitle(&saved.created.to_rfc3339());
                self.updated_row.set_subtitle(&saved.updated.to_rfc3339());
                self.rebuild();
            }
            Err(error) => {
                self.error_label.set_label(&error.to_string());
                self.error_label.set_visible(true);
            }
        }
    }
}

/// Tag-row widgets built for the properties dialog.
struct TagsRowWidgets {
    /// List row containing the tags editor.
    row: gtk::ListBoxRow,
    /// Flow box holding tag token chips.
    flow: gtk::FlowBox,
    /// Entry used to add a new tag.
    entry: gtk::Entry,
}

/// Builds the editable tags row and reports whether the existing tags shape is editable.
fn build_tags_row(note: &Note) -> (TagsRowWidgets, bool) {
    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    let content = gtk::Box::new(gtk::Orientation::Vertical, 8);
    content.set_margin_start(12);
    content.set_margin_end(12);
    content.set_margin_top(12);
    content.set_margin_bottom(12);
    let label = gtk::Label::builder().label("Tags").xalign(0.0).build();
    label.add_css_class("heading");
    let flow = gtk::FlowBox::new();
    flow.set_selection_mode(gtk::SelectionMode::None);
    flow.set_column_spacing(6);
    flow.set_row_spacing(6);
    flow.set_max_children_per_line(6);
    flow.set_homogeneous(false);
    let entry = gtk::Entry::builder()
        .placeholder_text("Add tag")
        .hexpand(true)
        .build();
    set_accessible_label(&entry, "Add tag");
    let unsupported = gtk::Label::builder()
        .label("This page's tags use an unsupported format and are kept unchanged")
        .xalign(0.0)
        .wrap(true)
        .visible(false)
        .build();
    unsupported.add_css_class("dim-label");
    content.append(&label);
    content.append(&flow);
    content.append(&entry);
    content.append(&unsupported);
    row.set_child(Some(&content));

    let editable = note.tags().is_some();
    if !editable {
        entry.set_sensitive(false);
        entry.set_placeholder_text(Some("Tags cannot be edited"));
        unsupported.set_visible(true);
    }
    (TagsRowWidgets { row, flow, entry }, editable)
}

/// Builds one read-only timestamp property row.
fn build_timestamp_row(title: &str, timestamp: &str) -> adw::ActionRow {
    adw::ActionRow::builder()
        .title(title)
        .subtitle(timestamp)
        .build()
}

impl ShellUi {
    /// Opens the properties dialog for the open page after flushing pending edits.
    pub(super) fn request_properties(self: &Rc<Self>) {
        if self.state.borrow().note.is_none() {
            return;
        }
        if !self.flush_pending_changes() {
            return;
        }
        let Some(page_base) = self.selected_page_base() else {
            return;
        };
        self.open_properties_for_page(&page_base, PropertiesFocus::OpenPage);
    }

    /// Opens properties for a clicked sidebar page row without switching the open page.
    pub(super) fn request_properties_from_context_menu(self: &Rc<Self>, page_base: &Path) {
        if self.state.borrow().notebook.is_none() {
            return;
        }
        if !self.flush_pending_changes() {
            return;
        }
        self.open_properties_for_page(page_base, PropertiesFocus::Sidebar(page_base.to_path_buf()));
    }

    /// Loads a properties target for a page base and shows its dialog or an error toast.
    fn open_properties_for_page(self: &Rc<Self>, page_base: &Path, focus: PropertiesFocus) {
        match self.properties_target(page_base) {
            Some(target) => self.show_properties_dialog(target, focus),
            None => self.show_toast("Couldn't open page properties"),
        }
    }

    /// Builds a properties target from open state or from the notebook folder on disk.
    fn properties_target(&self, page_base: &Path) -> Option<PropertiesTarget> {
        let root = self.notebook_root()?;
        let content_path = root.join(page_content_path(page_base));
        let selected = self.state.borrow().selected_note.clone();
        let is_open = selected.as_deref() == Some(content_path.as_path());
        if is_open {
            let state = self.state.borrow();
            let note = state.note.clone()?;
            return Some(PropertiesTarget {
                content_path,
                note,
                draft: state.draft,
                is_open: true,
            });
        }
        if is_regular_file(&content_path) {
            let note = load_note(&content_path).ok()?;
            return Some(PropertiesTarget {
                content_path,
                note,
                draft: false,
                is_open: false,
            });
        }
        if is_real_directory(&root.join(page_base)) {
            let title = page_display_title("", page_base);
            let note = Note::draft(&title, "", Local::now().fixed_offset());
            return Some(PropertiesTarget {
                content_path,
                note,
                draft: true,
                is_open: false,
            });
        }
        None
    }

    /// Builds and presents the modal properties dialog for a target page.
    fn show_properties_dialog(self: &Rc<Self>, target: PropertiesTarget, focus: PropertiesFocus) {
        let dialog = adw::Dialog::builder()
            .title("Properties")
            .content_width(420)
            .build();
        let header = adw::HeaderBar::new();
        header.set_show_start_title_buttons(false);
        header.set_show_end_title_buttons(false);
        let close = gtk::Button::with_label("Close");
        header.pack_end(&close);

        let content = gtk::Box::new(gtk::Orientation::Vertical, 12);
        content.set_margin_start(18);
        content.set_margin_end(18);
        content.set_margin_top(12);
        content.set_margin_bottom(18);
        let heading = gtk::Label::builder()
            .label("Properties")
            .xalign(0.0)
            .wrap(true)
            .build();
        heading.add_css_class("title-3");
        content.append(&heading);

        let list = gtk::ListBox::new();
        list.add_css_class("boxed-list");
        list.set_selection_mode(gtk::SelectionMode::None);
        let (tags_row, editable_tags) = build_tags_row(&target.note);
        let created_row = build_timestamp_row("Created", &target.note.created.to_rfc3339());
        let updated_row = build_timestamp_row("Updated", &target.note.updated.to_rfc3339());
        list.append(&tags_row.row);
        list.append(&created_row);
        list.append(&updated_row);

        let error_label = gtk::Label::builder()
            .xalign(0.0)
            .wrap(true)
            .hexpand(true)
            .visible(false)
            .build();
        error_label.add_css_class("error");
        content.append(&list);
        content.append(&error_label);

        let toolbar = adw::ToolbarView::new();
        toolbar.add_top_bar(&header);
        toolbar.set_content(Some(&content));
        dialog.set_child(Some(&toolbar));

        let initial_tags = target.note.tags().unwrap_or_default();
        let properties = Rc::new(PropertiesUi {
            shell: Rc::clone(self),
            tags_flow: tags_row.flow,
            tag_entry: tags_row.entry.clone(),
            error_label,
            created_row,
            updated_row,
            tags: Rc::new(RefCell::new(initial_tags)),
            target: RefCell::new(target),
        });
        properties.rebuild();
        let entry_focus = tags_row.entry.clone();

        if editable_tags {
            let tag_entry = tags_row.entry;
            let tag_context = Rc::clone(&properties);
            tag_entry.connect_activate(move |_| tag_context.add_tags());
            let context_keys = Rc::clone(&properties);
            let keys = gtk::EventControllerKey::new();
            keys.set_propagation_phase(gtk::PropagationPhase::Capture);
            keys.connect_key_pressed(move |_, key, _, _| {
                if key == gtk::gdk::Key::comma {
                    context_keys.add_tags();
                    glib::Propagation::Stop
                } else {
                    glib::Propagation::Proceed
                }
            });
            tag_entry.add_controller(keys);
        }

        let dialog_close = dialog.clone();
        close.connect_clicked(move |_| {
            dialog_close.close();
        });
        let shell_closed = Rc::clone(self);
        dialog.connect_closed(move |_| shell_closed.focus_after_properties(focus.clone()));

        dialog.present(Some(&self.window));
        let close_focus = close;
        let _ = glib::idle_add_local_once(move || {
            if editable_tags {
                let _ = entry_focus.grab_focus();
            } else {
                let _ = close_focus.grab_focus();
            }
        });
    }

    /// Returns focus to the control that opened the properties dialog.
    fn focus_after_properties(&self, focus: PropertiesFocus) {
        match focus {
            PropertiesFocus::OpenPage => {
                if self.state.borrow().view_mode == ViewMode::Edit {
                    self.focus_title_entry();
                } else {
                    self.focus_read_view();
                }
            }
            PropertiesFocus::Sidebar(page_base) => self.focus_sidebar_row(&page_base),
        }
    }

    /// Focuses the sidebar row for a page base, falling back to the sidebar list.
    fn focus_sidebar_row(&self, page_base: &Path) {
        let index = {
            let state = self.state.borrow();
            state
                .sidebar_entries
                .iter()
                .position(|entry| entry.base_path == page_base)
        };
        let sidebar = self.sidebar_list.clone();
        let row = index
            .and_then(|index| i32::try_from(index).ok())
            .and_then(|index| sidebar.row_at_index(index));
        let _ = glib::idle_add_local_once(move || {
            if let Some(row) = row {
                let _ = row.grab_focus();
            } else {
                let _ = sidebar.grab_focus();
            }
        });
    }

    /// Persists a tag list for a target page through the shared atomic save path.
    ///
    /// Open-page targets update the shell state and record banner failures;
    /// non-open targets persist to their own content path without touching the
    /// open editor, selection, or history.
    fn save_properties_tags(
        &self,
        target: &PropertiesTarget,
        tags: &[String],
    ) -> Result<Note, NoteError> {
        let mut note = target.note.clone();
        if !note.set_tags(tags) {
            return Err(NoteError::Write {
                path: target.content_path.clone(),
                source: io::Error::other("tags use an unsupported format"),
            });
        }
        let now = Local::now().fixed_offset();
        let was_draft = target.draft;
        let result = if was_draft {
            let mut new_note = Note::new(&note.title, &note.body, now);
            new_note.metadata = note.metadata.clone();
            save_new_note_file(&target.content_path, &new_note).map(|()| new_note)
        } else {
            save_note(&target.content_path, &mut note, now).map(|()| note)
        };
        match result {
            Ok(saved) => {
                if target.is_open {
                    {
                        let mut state = self.state.borrow_mut();
                        state.note = Some(saved.clone());
                        if was_draft {
                            state.draft = false;
                        }
                        state.save_error = None;
                    }
                    self.hide_save_banner();
                    self.sync_controls();
                }
                if was_draft || !target.is_open {
                    let _ = self.reload_notebook_from_disk();
                    self.refresh_sidebar();
                }
                self.rerender_read_if_active();
                Ok(saved)
            }
            Err(error) => {
                if target.is_open {
                    self.record_save_error(&error);
                }
                Err(error)
            }
        }
    }
}
