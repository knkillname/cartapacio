//! Page properties dialog and tag editing flow.
//!
//! The dialog shows a tagged `Tags` field, read-only managed timestamps, and
//! generic capability page-detail sections computed from the current notebook
//! snapshot. Tag changes persist through the shared save path while preserving
//! unknown metadata and refusing to overwrite unexpected `tags` shapes.

use std::cell::RefCell;
use std::io;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use adw::prelude::*;
use chrono::Local;
use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use cartapacio::capabilities::{
    PageContext, PageDetail, PageDetailAction, PageDetailEntry, PageDetailSection,
};
use cartapacio::document::markdown::parse_markdown;
use cartapacio::document::note::{Note, NoteError, load_note, save_note};
use cartapacio::notebook::{materialize_note_file, page_content_path};

use crate::app::mnemonics::{MnemonicAllocator, mnemonic_button, mnemonic_label};
use crate::app::{ShellUi, ViewMode, is_real_directory, is_regular_file, set_accessible_label};

/// Builds the in-memory draft note shown for a pending directory page.
fn properties_draft_note(page_base: &Path, now: chrono::DateTime<chrono::FixedOffset>) -> Note {
    let title = crate::app::pages::pending_draft_title(page_base);
    Note::draft(&title, "", now)
}

/// Access key for the dialog header Close button.
const CLOSE_MNEMONIC: char = 'C';
/// Access key for the Tags field label.
const TAGS_MNEMONIC: char = 'T';

/// Returns the base allocator with fixed dialog controls reserved.
fn properties_mnemonic_base() -> MnemonicAllocator {
    let mut mnemonics = MnemonicAllocator::new();
    mnemonics.claim("Close", Some(CLOSE_MNEMONIC));
    mnemonics.claim("Tags", Some(TAGS_MNEMONIC));
    mnemonics
}

/// Callback invoked when an actionable page-detail entry is activated.
type ActionCallback = Rc<dyn Fn(PageDetailAction)>;

/// A page targeted by the properties dialog, whether or not it is open in the editor.
#[derive(Clone)]
struct PropertiesTarget {
    /// Absolute path of the target page's `.md` content file.
    content_path: PathBuf,
    /// Notebook-relative base path of the target page.
    base_path: PathBuf,
    /// Loaded or in-memory note for the target page.
    note: Note,
    /// Whether the target is an implicit directory page without a content file.
    draft: bool,
    /// Whether this target is the currently open page in the shell.
    is_open: bool,
}

/// Control that should regain focus after the properties dialog closes.
#[derive(Debug, Clone, PartialEq, Eq)]
enum PropertiesFocus {
    /// Return to the open page's title field in Edit or its Read view in Read.
    OpenPage,
    /// Return to the originating sidebar page row (or the sidebar list).
    Sidebar(PathBuf),
}

/// Action taken after the properties dialog closes.
#[derive(Debug, Clone, PartialEq, Eq)]
enum PropertiesDismissal {
    /// Navigate to the pending page entry target instead of restoring focus.
    Navigate(PathBuf),
    /// Restore focus to the control that opened the dialog.
    RestoreFocus(PropertiesFocus),
}

/// Consumes a pending navigation target or falls back to normal focus restoration.
fn properties_dismissal(
    pending: &mut Option<PathBuf>,
    focus: PropertiesFocus,
) -> PropertiesDismissal {
    pending.take().map_or(
        PropertiesDismissal::RestoreFocus(focus),
        PropertiesDismissal::Navigate,
    )
}

/// Widgets and mutable tag state for one open properties dialog.
struct PropertiesUi {
    /// Shell used to persist tag changes through the page save path.
    shell: Rc<ShellUi>,
    /// Dialog being presented, used to close before navigating to a page entry.
    dialog: adw::Dialog,
    /// Pending absolute page path opened after the dialog closes.
    pending_navigation: Rc<RefCell<Option<PathBuf>>>,
    /// Container receiving generic page-detail sections.
    details_container: gtk::Box,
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
    /// Base access-key allocator reserved by the dialog's fixed controls.
    mnemonics: MnemonicAllocator,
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
                self.refresh_details();
            }
            Err(error) => {
                self.error_label.set_label(&error.to_string());
                self.error_label.set_visible(true);
            }
        }
    }

    /// Recomputes and renders capability page-detail sections for the current target.
    fn refresh_details(self: &Rc<Self>) {
        let (note, base_path) = {
            let target = self.target.borrow();
            (target.note.clone(), target.base_path.clone())
        };
        let (features, notebook) = {
            let state = self.shell.state.borrow();
            (state.features.clone(), state.notebook.clone())
        };
        let root = self.shell.notebook_root();
        let document = parse_markdown(&note.body);
        let relative_path = page_content_path(&base_path);
        let context = PageContext {
            document: &document,
            relative_path: Some(&relative_path),
            note: Some(&note),
            notebook_root: root.as_deref(),
            notebook: notebook.as_ref(),
        };
        let details = features.page_details(&context);
        let context_details = Rc::clone(self);
        let on_action: ActionCallback = Rc::new(move |action| {
            context_details.activate_detail(&action);
        });
        let mut mnemonics = self.mnemonics.clone();
        render_page_details(
            &self.details_container,
            &details,
            &on_action,
            &mut mnemonics,
        );
    }

    /// Closes the dialog with a pending page navigation target when an entry is activated.
    fn activate_detail(self: &Rc<Self>, action: &PageDetailAction) {
        if let PageDetailAction::OpenPage { relative_path } = action
            && let Some(root) = self.shell.notebook_root()
        {
            *self.pending_navigation.borrow_mut() = Some(root.join(relative_path));
            self.dialog.close();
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
    let label = gtk::Label::with_mnemonic(&mnemonic_label("Tags", Some(TAGS_MNEMONIC)));
    label.set_xalign(0.0);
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
    label.set_mnemonic_widget(Some(&entry));
    let unsupported = gtk::Label::builder()
        .label("This page’s tags use an unsupported format and are kept unchanged")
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

/// Base dialog widgets installed before tag and detail state is wired.
struct PropertiesChrome {
    /// Header close button.
    close: gtk::Button,
    /// Flow box holding tag token chips.
    tags_flow: gtk::FlowBox,
    /// Entry used to add a new tag.
    tag_entry: gtk::Entry,
    /// Whether the target's existing tags shape is editable.
    editable_tags: bool,
    /// Read-only created timestamp row.
    created_row: adw::ActionRow,
    /// Read-only updated timestamp row.
    updated_row: adw::ActionRow,
    /// Container receiving generic page-detail sections.
    details_container: gtk::Box,
    /// Inline error message shown when saving fails.
    error_label: gtk::Label,
}

/// Builds and installs the scrolled dialog chrome, base rows, and details container.
fn build_properties_chrome(dialog: &adw::Dialog, target: &PropertiesTarget) -> PropertiesChrome {
    let header = adw::HeaderBar::new();
    header.set_show_start_title_buttons(false);
    header.set_show_end_title_buttons(false);
    let close = mnemonic_button("Close", Some(CLOSE_MNEMONIC));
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

    let details_container = gtk::Box::new(gtk::Orientation::Vertical, 12);
    details_container.set_visible(false);

    let error_label = gtk::Label::builder()
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .visible(false)
        .build();
    error_label.add_css_class("error");
    content.append(&list);
    content.append(&details_container);
    content.append(&error_label);

    let scrolled = gtk::ScrolledWindow::new();
    scrolled.set_policy(gtk::PolicyType::Never, gtk::PolicyType::Automatic);
    scrolled.set_propagate_natural_height(true);
    scrolled.set_max_content_height(560);
    scrolled.set_hexpand(true);
    scrolled.set_child(Some(&content));

    let toolbar = adw::ToolbarView::new();
    toolbar.add_top_bar(&header);
    toolbar.set_content(Some(&scrolled));
    dialog.set_child(Some(&toolbar));

    PropertiesChrome {
        close,
        tags_flow: tags_row.flow,
        tag_entry: tags_row.entry,
        editable_tags,
        created_row,
        updated_row,
        details_container,
        error_label,
    }
}

/// Connects tag-entry Return, comma, and key-controller behavior.
fn connect_tag_entry(properties: &Rc<PropertiesUi>, tag_entry: &gtk::Entry) {
    let tag_context = Rc::clone(properties);
    tag_entry.connect_activate(move |_| tag_context.add_tags());
    let context_keys = Rc::clone(properties);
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

impl ShellUi {
    /// Opens the properties dialog for the open page after flushing pending edits.
    pub(in crate::app) fn request_properties(self: &Rc<Self>) {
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
    pub(in crate::app) fn request_properties_from_context_menu(self: &Rc<Self>, page_base: &Path) {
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
            None => self.show_toast("Couldn’t open page properties"),
        }
    }

    /// Builds a properties target from open state or from the notebook folder on disk.
    fn properties_target(&self, page_base: &Path) -> Option<PropertiesTarget> {
        let root = self.notebook_root()?;
        let content_path = root.join(page_content_path(page_base));
        let base_path = page_base.to_path_buf();
        let selected = self.state.borrow().selected_note.clone();
        let is_open = selected.as_deref() == Some(content_path.as_path());
        if is_open {
            let state = self.state.borrow();
            let note = state.note.clone()?;
            return Some(PropertiesTarget {
                content_path,
                base_path,
                note,
                draft: state.draft,
                is_open: true,
            });
        }
        if is_regular_file(&content_path) {
            let note = load_note(&content_path).ok()?;
            return Some(PropertiesTarget {
                content_path,
                base_path,
                note,
                draft: false,
                is_open: false,
            });
        }
        if is_real_directory(&root.join(page_base)) {
            let note = properties_draft_note(page_base, Local::now().fixed_offset());
            return Some(PropertiesTarget {
                content_path,
                base_path,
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
        let chrome = build_properties_chrome(&dialog, &target);
        let PropertiesChrome {
            close,
            tags_flow,
            tag_entry,
            editable_tags,
            created_row,
            updated_row,
            details_container,
            error_label,
        } = chrome;
        let entry_focus = tag_entry.clone();
        let pending_navigation = Rc::new(RefCell::new(None::<PathBuf>));
        let initial_tags = target.note.tags().unwrap_or_default();
        let properties = Rc::new(PropertiesUi {
            shell: Rc::clone(self),
            dialog: dialog.clone(),
            pending_navigation: Rc::clone(&pending_navigation),
            details_container,
            tags_flow,
            tag_entry: tag_entry.clone(),
            error_label,
            created_row,
            updated_row,
            tags: Rc::new(RefCell::new(initial_tags)),
            mnemonics: properties_mnemonic_base(),
            target: RefCell::new(target),
        });
        properties.rebuild();
        properties.refresh_details();
        if editable_tags {
            connect_tag_entry(&properties, &tag_entry);
        }

        let dialog_close = dialog.clone();
        close.connect_clicked(move |_| {
            dialog_close.close();
        });
        let shell_closed = Rc::clone(self);
        let pending_closed = Rc::clone(&pending_navigation);
        dialog.connect_closed(move |_| {
            match properties_dismissal(&mut pending_closed.borrow_mut(), focus.clone()) {
                PropertiesDismissal::Navigate(target) => shell_closed.request_open_note(&target),
                PropertiesDismissal::RestoreFocus(focus) => {
                    shell_closed.focus_after_properties(focus);
                }
            }
        });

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
            let Some(root) = self.notebook_root() else {
                return Err(NoteError::Write {
                    path: target.content_path.clone(),
                    source: io::Error::other("notebook root unavailable"),
                });
            };
            let Ok(relative) = target.content_path.strip_prefix(&root) else {
                return Err(NoteError::Write {
                    path: target.content_path.clone(),
                    source: io::Error::other("draft path is outside the notebook"),
                });
            };
            if self
                .state
                .borrow()
                .notebook_settings
                .hides_relative_path(relative)
            {
                return Err(NoteError::Write {
                    path: target.content_path.clone(),
                    source: io::Error::other("draft path is inside an ignored folder"),
                });
            }
            materialize_note_file(&root, relative, &new_note).map_err(|error| {
                NoteError::Write {
                    path: target.content_path.clone(),
                    source: io::Error::other(error.to_string()),
                }
            })?;
            Ok(new_note)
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

/// Replaces a details container with generic capability page-detail sections.
fn render_page_details(
    container: &gtk::Box,
    details: &[PageDetail],
    on_action: &ActionCallback,
    mnemonics: &mut MnemonicAllocator,
) {
    while let Some(child) = container.first_child() {
        container.remove(&child);
    }
    for detail in details {
        container.append(&build_detail(detail, on_action, mnemonics));
    }
    container.set_visible(!details.is_empty());
}

/// Builds one collapsible page-detail panel using a boxed list and expander row.
fn build_detail(
    detail: &PageDetail,
    on_action: &ActionCallback,
    mnemonics: &mut MnemonicAllocator,
) -> gtk::Widget {
    let list = gtk::ListBox::new();
    list.add_css_class("boxed-list");
    list.set_selection_mode(gtk::SelectionMode::None);

    let mnemonic = mnemonics.claim(&detail.title, None);
    let expander = adw::ExpanderRow::builder()
        .title(mnemonic_label(&detail.title, mnemonic))
        .use_underline(true)
        .enable_expansion(detail.collapsible)
        .expanded(detail.expanded || !detail.collapsible)
        .build();
    set_accessible_label(&expander, &detail.title);

    for section in &detail.sections {
        append_section(&expander, section, on_action, mnemonics);
    }
    list.append(&expander);
    list.upcast()
}

/// Appends one page-detail section and its entries to an expander row.
fn append_section(
    expander: &adw::ExpanderRow,
    section: &PageDetailSection,
    on_action: &ActionCallback,
    mnemonics: &mut MnemonicAllocator,
) {
    if let Some(title) = &section.title {
        expander.add_row(&section_heading_row(title));
    }
    if section.entries.is_empty() {
        if let Some(empty_text) = &section.empty_text {
            expander.add_row(&empty_state_row(empty_text));
        }
        return;
    }
    for entry in &section.entries {
        match &entry.action {
            PageDetailAction::None => {
                expander.add_row(&fact_row(entry));
            }
            action @ PageDetailAction::OpenPage { .. } => {
                let mnemonic = mnemonics.claim(&entry.label, None);
                expander.add_row(&action_row(
                    entry,
                    section.title.as_deref(),
                    action.clone(),
                    on_action,
                    mnemonic,
                ));
            }
        }
    }
}

/// Builds a non-activatable row wrapping a section heading label.
fn section_heading_row(title: &str) -> gtk::ListBoxRow {
    let label = gtk::Label::builder()
        .label(title)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    label.add_css_class("heading");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_top(6);
    label.set_margin_bottom(3);
    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&label));
    row
}

/// Builds a non-activatable row wrapping a dim empty-state message.
fn empty_state_row(message: &str) -> gtk::ListBoxRow {
    let label = gtk::Label::builder()
        .label(message)
        .xalign(0.0)
        .wrap(true)
        .hexpand(true)
        .build();
    label.add_css_class("dim-label");
    label.set_margin_start(12);
    label.set_margin_end(12);
    label.set_margin_top(6);
    label.set_margin_bottom(6);
    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&label));
    row
}

/// Builds a read-only fact row with label and value columns.
fn fact_row(entry: &PageDetailEntry) -> adw::ActionRow {
    let row = adw::ActionRow::builder()
        .title(entry.label.clone())
        .subtitle(entry.detail.clone().unwrap_or_default())
        .build();
    row.set_activatable(false);
    row
}

/// Builds an activatable entry row with a full-width flat button label.
fn action_row(
    entry: &PageDetailEntry,
    section_title: Option<&str>,
    action: PageDetailAction,
    on_action: &ActionCallback,
    mnemonic: Option<char>,
) -> gtk::ListBoxRow {
    let button = gtk::Button::new();
    button.add_css_class("flat");
    button.set_halign(gtk::Align::Fill);
    button.set_hexpand(true);

    let content = gtk::Box::new(gtk::Orientation::Horizontal, 6);
    content.set_margin_start(entry_indent(entry.level));
    content.set_margin_top(3);
    content.set_margin_bottom(3);

    let label = gtk::Label::with_mnemonic(&mnemonic_label(&entry.label, mnemonic));
    label.set_xalign(0.0);
    label.set_wrap(true);
    label.set_hexpand(true);
    label.set_mnemonic_widget(Some(&button));
    content.append(&label);
    if let Some(detail) = &entry.detail {
        let detail_label = gtk::Label::new(Some(detail));
        detail_label.add_css_class("dim-label");
        detail_label.set_valign(gtk::Align::Center);
        content.append(&detail_label);
    }
    button.set_child(Some(&content));

    let accessible_name = entry_accessible_name(entry, section_title);
    set_accessible_label(&button, &accessible_name);

    let callback = Rc::clone(on_action);
    button.connect_clicked(move |_| callback(action.clone()));

    let row = gtk::ListBoxRow::new();
    row.set_activatable(false);
    row.set_selectable(false);
    row.set_child(Some(&button));
    row
}

/// Returns the horizontal indentation in pixels for an entry nesting level.
const fn entry_indent(level: u8) -> i32 {
    if level <= 1 {
        0
    } else {
        (level as i32 - 1) * 16
    }
}

/// Builds a descriptive accessible name for an actionable page-detail entry.
fn entry_accessible_name(entry: &PageDetailEntry, section_title: Option<&str>) -> String {
    match &entry.action {
        PageDetailAction::OpenPage { .. } => section_title.map_or_else(
            || format!("Open {}", entry.label),
            |section| format!("Open {} from {section}", entry.label),
        ),
        PageDetailAction::None => entry.label.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        PropertiesDismissal, PropertiesFocus, entry_accessible_name, entry_indent,
        properties_dismissal, properties_draft_note, properties_mnemonic_base,
    };
    use cartapacio::capabilities::{PageDetailAction, PageDetailEntry};
    use chrono::DateTime;
    use std::path::PathBuf;

    #[test]
    fn pending_properties_draft_uses_directory_title_and_empty_tags_without_writing() {
        let now = DateTime::parse_from_rfc3339("2026-12-15T10:00:00+00:00").unwrap();
        let note = properties_draft_note(std::path::Path::new("Journal/2026/12"), now);
        assert_eq!(note.title, "12");
        assert_eq!(note.body, "");
        assert_eq!(note.tags(), Some(Vec::new()));
        assert_eq!(
            note.metadata.get("mime"),
            Some(&serde_yaml_ng::Value::from("application/x-cartapacio-note"))
        );
    }

    #[test]
    fn pending_navigation_skips_focus_restore_and_clears_target() {
        let mut pending = Some(PathBuf::from("/notebook/Notes.md"));
        assert_eq!(
            properties_dismissal(&mut pending, PropertiesFocus::OpenPage),
            PropertiesDismissal::Navigate(PathBuf::from("/notebook/Notes.md"))
        );
        assert_eq!(pending, None);
    }

    #[test]
    fn closing_without_navigation_restores_original_focus() {
        let mut pending = None;
        let focus = PropertiesFocus::Sidebar(PathBuf::from("Notes"));
        assert_eq!(
            properties_dismissal(&mut pending, focus.clone()),
            PropertiesDismissal::RestoreFocus(focus)
        );
        assert_eq!(pending, None);
    }

    #[test]
    fn level_indentation_is_distinct_and_compact() {
        assert_eq!(entry_indent(0), 0);
        assert_eq!(entry_indent(1), 0);
        assert_eq!(entry_indent(2), 16);
        assert_eq!(entry_indent(6), 80);
    }

    #[test]
    fn accessible_names_include_sections_for_navigation_entries() {
        let page = PageDetailEntry {
            label: "Notes".to_owned(),
            detail: None,
            level: 0,
            action: PageDetailAction::OpenPage {
                relative_path: PathBuf::from("Notes.md"),
            },
        };
        assert_eq!(
            entry_accessible_name(&page, Some("See Also")),
            "Open Notes from See Also"
        );
        assert_eq!(entry_accessible_name(&page, None), "Open Notes");
        let fact = PageDetailEntry {
            label: "Words".to_owned(),
            detail: Some("42".to_owned()),
            level: 0,
            action: PageDetailAction::None,
        };
        assert_eq!(entry_accessible_name(&fact, Some("Page Facts")), "Words");
    }

    #[test]
    fn detail_access_keys_avoid_fixed_dialog_keys_and_stay_unique() {
        let mut mnemonics = properties_mnemonic_base();
        let mut used = vec!['c', 't'];
        for label in [
            "What Links Here",
            "See Also",
            "Related Pages",
            "Page Facts",
            "Notes",
            "Projects",
        ] {
            let mnemonic = mnemonics
                .claim(label, None)
                .unwrap_or_else(|| panic!("no access key for `{label}`"));
            let key = mnemonic.to_ascii_lowercase();
            assert!(
                used.iter().all(|&existing| existing != key),
                "access key `{mnemonic}` for `{label}` collides with fixed dialog keys"
            );
            used.push(key);
        }
    }
}
