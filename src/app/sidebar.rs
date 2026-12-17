//! Sidebar page flattening, rendering, and row-to-page mapping.
//!
//! [`rebuild_sidebar`] flattens the unified notebook page tree into
//! `GtkListBox` rows and returns a [`SidebarEntry`] vector parallel to row
//! indexes. Every row is an activatable page entry with consistent page
//! iconography and subpage indentation; the index mapping is the invariant
//! used by activation and context-menu handlers.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;

use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::i18n::tf;
use cartapacio::notebook::{Notebook, Page, current_page_title, page_content_path};

use super::set_accessible_label;
use super::style::SIDEBAR_DISCLOSURE_CLASS;

/// In-session collapsed state for sidebar page branches.
///
/// Branches are expanded by default, so only collapsed base paths are stored.
/// The model has no filesystem or persistence dependency; callers own retention
/// and reset policy for the active notebook.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct SidebarExpansion {
    /// Notebook-relative page base paths whose descendants are currently hidden.
    collapsed_paths: HashSet<PathBuf>,
}

impl SidebarExpansion {
    /// Reports whether the page branch at `base_path` is collapsed.
    pub(super) fn is_collapsed(&self, base_path: &Path) -> bool {
        self.collapsed_paths.contains(base_path)
    }

    /// Collapses an expanded branch or expands a collapsed branch at `base_path`.
    pub(super) fn toggle(&mut self, base_path: &Path) {
        if !self.collapsed_paths.remove(base_path) {
            self.collapsed_paths.insert(base_path.to_path_buf());
        }
    }

    /// Expands every collapsed ancestor of `base_path` so its row becomes visible.
    pub(super) fn reveal_ancestors(&mut self, base_path: &Path) {
        for ancestor in base_path.ancestors().skip(1) {
            if ancestor.as_os_str().is_empty() {
                continue;
            }
            self.collapsed_paths.remove(ancestor);
        }
    }

    /// Drops collapsed entries whose page base paths no longer exist in `pages`.
    pub(super) fn retain_existing(&mut self, pages: &[Page]) {
        let mut existing = HashSet::new();
        collect_base_paths(pages, &mut existing);
        self.collapsed_paths.retain(|path| existing.contains(path));
    }
}

/// Collects every page base path in a page tree, including nested subpages.
fn collect_base_paths(pages: &[Page], existing: &mut HashSet<PathBuf>) {
    for page in pages {
        existing.insert(page.base_path.clone());
        collect_base_paths(&page.subpages, existing);
    }
}

/// Flattened display row before GTK widgets are created.
#[derive(Debug, Clone, PartialEq, Eq)]
struct SidebarRow {
    /// Initial label before a page's YAML title is loaded.
    label: String,
    /// Notebook-relative base path of the page.
    base_path: PathBuf,
    /// Nesting depth used for left indentation.
    depth: usize,
    /// Whether the page has nested subpages that can be disclosed or hidden.
    has_subpages: bool,
    /// Whether the page's subpages are visible in the current flattening.
    expanded: bool,
}

/// Mapping from a sidebar list row index back to its page paths.
///
/// Stored alongside rebuilt rows so callbacks resolve the target after the
/// `GtkListBox` has been repopulated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct SidebarEntry {
    /// Notebook-relative base path of the page.
    pub(super) base_path: PathBuf,
    /// Logical notebook-relative `.md` content path used for active matching.
    pub(super) content_path: PathBuf,
}

/// Returns the page base path for a sidebar row, or `None` for an invalid index.
pub(super) fn page_base_at(entries: &[SidebarEntry], index: usize) -> Option<PathBuf> {
    entries.get(index).map(|entry| entry.base_path.clone())
}

/// Callback invoked when a sidebar disclosure control toggles its page branch.
pub(super) type SidebarToggleCallback = Rc<dyn Fn(&Path)>;

/// Size of the flat disclosure button and its leaf-row alignment spacer.
const DISCLOSURE_SIZE: i32 = 24;

/// Rebuilds all sidebar rows for a notebook and returns the row-index mapping.
///
/// Page rows display the YAML title when a content file is readable, falling
/// back to the directory/file stem. Collapsed branches omit their descendant
/// rows from both the widget list and the parallel entry mapping. The active
/// page row is selected after rebuilding; clearing and repopulating invalidates
/// old row pointers. When `focus_disclosure` names a visible branch, its
/// rebuilt disclosure control regains keyboard focus on the next idle turn.
pub(super) fn rebuild_sidebar(
    list: &gtk::ListBox,
    notebook: &Notebook,
    expansion: &SidebarExpansion,
    active_content: Option<&Path>,
    focus_disclosure: Option<&Path>,
    on_toggle: &SidebarToggleCallback,
) -> Vec<SidebarEntry> {
    list.remove_all();
    let rows = flatten_rows(notebook, expansion);
    let entries: Vec<_> = rows.iter().map(sidebar_entry).collect();
    let mut active_row = None;
    let mut focus_button = None;
    for (row, entry) in rows.iter().zip(&entries) {
        let absolute = notebook.root.join(&entry.content_path);
        let title = current_page_title(&notebook.root, &row.base_path);
        let is_active =
            active_content.is_some_and(|active| active == absolute || active == entry.content_path);
        let (list_row, disclosure) = build_row(row, &title, is_active, on_toggle);
        list.append(&list_row);
        if is_active {
            active_row = Some(list_row);
        }
        if focus_disclosure == Some(row.base_path.as_path()) {
            focus_button = disclosure;
        }
    }
    if let Some(row) = active_row {
        list.select_row(Some(&row));
    }
    if let Some(button) = focus_button {
        let _ = gtk::glib::idle_add_local_once(move || {
            let _ = button.grab_focus();
        });
    }
    entries
}

/// Builds the row-index mapping entry for one flattened display row.
fn sidebar_entry(row: &SidebarRow) -> SidebarEntry {
    SidebarEntry {
        base_path: row.base_path.clone(),
        content_path: page_content_path(&row.base_path),
    }
}

/// Flattens the page tree depth-first into visible display rows.
fn flatten_rows(notebook: &Notebook, expansion: &SidebarExpansion) -> Vec<SidebarRow> {
    let mut rows = Vec::new();
    for page in &notebook.pages {
        push_page_rows(page, 0, expansion, &mut rows);
    }
    rows
}

/// Appends a page and, unless it is collapsed, its nested subpages at the given depth.
fn push_page_rows(
    page: &Page,
    depth: usize,
    expansion: &SidebarExpansion,
    rows: &mut Vec<SidebarRow>,
) {
    let has_subpages = !page.subpages.is_empty();
    let expanded = !has_subpages || !expansion.is_collapsed(&page.base_path);
    rows.push(SidebarRow {
        label: page.name.clone(),
        base_path: page.base_path.clone(),
        depth,
        has_subpages,
        expanded,
    });
    if !expanded {
        return;
    }
    for child in &page.subpages {
        push_page_rows(child, depth + 1, expansion, rows);
    }
}

/// Returns the directional symbolic icon name for a branch disclosure state.
const fn disclosure_icon_name(expanded: bool) -> &'static str {
    if expanded {
        "pan-down-symbolic"
    } else {
        "pan-end-symbolic"
    }
}

/// Returns the accessible name and tooltip for a page branch disclosure control.
fn disclosure_accessible_name(title: &str, expanded: bool) -> String {
    if expanded {
        tf("Collapse %1$s, expanded", &[&title])
    } else {
        tf("Expand %1$s, collapsed", &[&title])
    }
}

/// Reports whether a key activates the focused disclosure button.
fn is_disclosure_activation_key(key: gtk::gdk::Key) -> bool {
    matches!(
        key,
        gtk::gdk::Key::space | gtk::gdk::Key::Return | gtk::gdk::Key::KP_Enter
    ) || key == gtk::gdk::Key::ISO_Enter
}

/// Builds one sidebar list row with indentation, optional disclosure, icon, label, and tooltip.
///
/// Every page row is activatable and selectable. Only rows with subpages receive
/// a focusable flat disclosure button; leaf rows get a presentational spacer so
/// page icons stay aligned. The decorative icon is marked presentational so
/// screen readers announce only the row label and disclosure control.
fn build_row(
    row: &SidebarRow,
    title: &str,
    active: bool,
    on_toggle: &SidebarToggleCallback,
) -> (gtk::ListBoxRow, Option<gtk::Button>) {
    let list_row = gtk::ListBoxRow::new();
    list_row.set_activatable(true);
    list_row.set_selectable(true);

    let container = gtk::Box::new(gtk::Orientation::Horizontal, 8);
    // Cap indentation so deeply nested pages keep readable label width.
    let depth = i32::try_from(row.depth.min(6)).unwrap_or_default();
    container.set_margin_start(12 + depth * 16);
    container.set_margin_end(12);
    container.set_margin_top(6);
    container.set_margin_bottom(6);

    let disclosure = row
        .has_subpages
        .then(|| build_disclosure_button(row, title, on_toggle));
    if let Some(button) = &disclosure {
        container.append(button);
        install_disclosure_key_guard(&list_row, button);
    } else {
        let spacer = gtk::Box::new(gtk::Orientation::Horizontal, 0);
        spacer.set_size_request(DISCLOSURE_SIZE, DISCLOSURE_SIZE);
        spacer.set_can_target(false);
        spacer.set_accessible_role(gtk::AccessibleRole::Presentation);
        container.append(&spacer);
    }

    let icon = gtk::Image::from_icon_name("text-x-generic-symbolic");
    icon.add_css_class("dim-label");
    icon.set_valign(gtk::Align::Center);
    icon.set_accessible_role(gtk::AccessibleRole::Presentation);
    container.append(&icon);

    let label = gtk::Label::builder()
        .label(title)
        .xalign(0.0)
        .hexpand(true)
        .ellipsize(gtk::pango::EllipsizeMode::End)
        .build();
    if active {
        label.add_css_class("heading");
    }
    if title.chars().count() > 20 {
        label.set_tooltip_text(Some(title));
    }
    container.append(&label);

    list_row.set_child(Some(&container));
    (list_row, disclosure)
}

/// Builds the accessible flat disclosure button for a page with subpages.
fn build_disclosure_button(
    row: &SidebarRow,
    title: &str,
    on_toggle: &SidebarToggleCallback,
) -> gtk::Button {
    let button = gtk::Button::builder()
        .icon_name(disclosure_icon_name(row.expanded))
        .has_frame(false)
        .valign(gtk::Align::Center)
        .build();
    button.add_css_class("flat");
    button.add_css_class(SIDEBAR_DISCLOSURE_CLASS);
    button.set_size_request(DISCLOSURE_SIZE, DISCLOSURE_SIZE);
    let accessible_name = disclosure_accessible_name(title, row.expanded);
    button.set_tooltip_text(Some(&accessible_name));
    set_accessible_label(&button, &accessible_name);
    button.update_state(&[gtk::accessible::State::Expanded(Some(row.expanded))]);

    let base_path = row.base_path.clone();
    let toggle = Rc::clone(on_toggle);
    button.connect_clicked(move |_| toggle(&base_path));
    button
}

/// Stops disclosure activation keys from bubbling to row activation.
///
/// The button handles its own activation and emits `clicked`; if an activation
/// key reaches the parent row because the button did not consume it, this
/// controller prevents the list from opening or switching the page.
fn install_disclosure_key_guard(list_row: &gtk::ListBoxRow, button: &gtk::Button) {
    let keys = gtk::EventControllerKey::new();
    keys.set_propagation_phase(gtk::PropagationPhase::Bubble);
    let disclosure = button.downgrade();
    keys.connect_key_pressed(move |_, key, _, _| {
        let disclosure_focused = disclosure
            .upgrade()
            .is_some_and(|button| button.has_focus());
        if disclosure_focused && is_disclosure_activation_key(key) {
            gtk::glib::Propagation::Stop
        } else {
            gtk::glib::Propagation::Proceed
        }
    });
    list_row.add_controller(keys);
}

#[cfg(test)]
mod tests {
    use super::{
        SidebarEntry, SidebarExpansion, SidebarRow, disclosure_accessible_name,
        disclosure_icon_name, flatten_rows, is_disclosure_activation_key, page_base_at,
        sidebar_entry,
    };
    use cartapacio::notebook::{Notebook, Page};
    use gtk4 as gtk;
    use std::fs;
    use std::path::{Path, PathBuf};

    fn page(name: &str, base: &str, has_content_file: bool, subpages: Vec<Page>) -> Page {
        Page {
            name: name.to_owned(),
            base_path: PathBuf::from(base),
            has_content_file,
            subpages,
        }
    }

    fn row(
        label: &str,
        base: &str,
        depth: usize,
        has_subpages: bool,
        expanded: bool,
    ) -> SidebarRow {
        SidebarRow {
            label: label.to_owned(),
            base_path: PathBuf::from(base),
            depth,
            has_subpages,
            expanded,
        }
    }

    fn leaf(label: &str, base: &str, depth: usize) -> SidebarRow {
        row(label, base, depth, false, true)
    }

    fn branch(label: &str, base: &str, depth: usize, expanded: bool) -> SidebarRow {
        row(label, base, depth, true, expanded)
    }

    #[test]
    fn expansion_defaults_to_expanded_and_toggles_branches_independently() {
        let mut expansion = SidebarExpansion::default();

        assert!(!expansion.is_collapsed(Path::new("Projects")));
        assert!(!expansion.is_collapsed(Path::new("Projects/Plan")));

        expansion.toggle(Path::new("Projects"));
        assert!(expansion.is_collapsed(Path::new("Projects")));
        assert!(!expansion.is_collapsed(Path::new("Projects/Plan")));

        expansion.toggle(Path::new("Projects"));
        assert!(!expansion.is_collapsed(Path::new("Projects")));
    }

    #[test]
    fn reveal_ancestors_expands_every_collapsed_prefix_but_not_the_page() {
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        expansion.toggle(Path::new("Projects/2026"));
        expansion.toggle(Path::new("Projects/2026/Q1"));
        expansion.toggle(Path::new("Archive"));

        expansion.reveal_ancestors(Path::new("Projects/2026/Q1"));

        assert!(!expansion.is_collapsed(Path::new("Projects")));
        assert!(!expansion.is_collapsed(Path::new("Projects/2026")));
        assert!(expansion.is_collapsed(Path::new("Projects/2026/Q1")));
        assert!(expansion.is_collapsed(Path::new("Archive")));
    }

    #[test]
    fn retain_existing_prunes_stale_paths_and_keeps_existing_nested_pages() {
        let pages = vec![page(
            "Projects",
            "Projects",
            true,
            vec![page("Plan", "Projects/Plan", true, Vec::new())],
        )];
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        expansion.toggle(Path::new("Projects/Plan"));
        expansion.toggle(Path::new("Projects/Deleted"));
        expansion.toggle(Path::new("Archive"));

        expansion.retain_existing(&pages);

        assert!(expansion.is_collapsed(Path::new("Projects")));
        assert!(expansion.is_collapsed(Path::new("Projects/Plan")));
        assert!(!expansion.is_collapsed(Path::new("Projects/Deleted")));
        assert!(!expansion.is_collapsed(Path::new("Archive")));
    }

    #[test]
    fn expansion_state_changes_do_not_write_notebook_files() {
        let root = std::env::temp_dir().join(format!(
            "cartapacio-sidebar-expansion-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("create notebook fixture");
        let note_path = root.join("Projects.md");
        fs::write(&note_path, "# Projects\n").expect("write fixture note");
        let before = fs::read(&note_path).expect("read fixture note");

        let pages = vec![page(
            "Projects",
            "Projects",
            true,
            vec![page("Plan", "Projects/Plan", true, Vec::new())],
        )];
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        expansion.reveal_ancestors(Path::new("Projects/Plan"));
        expansion.toggle(Path::new("Projects/Plan"));
        expansion.retain_existing(&pages);

        assert_eq!(fs::read(&note_path).expect("read fixture note"), before);
        assert_eq!(
            fs::read_dir(&root).expect("list notebook fixture").count(),
            1
        );
        let _ = fs::remove_dir_all(&root);
    }

    fn hierarchical_notebook() -> Notebook {
        Notebook {
            root: PathBuf::from("/tmp/notebook"),
            pages: vec![
                page(
                    "Projects",
                    "Projects",
                    true,
                    vec![
                        page(
                            "2026",
                            "Projects/2026",
                            false,
                            vec![page("Q1", "Projects/2026/Q1", true, Vec::new())],
                        ),
                        page("Plan", "Projects/Plan", true, Vec::new()),
                    ],
                ),
                page("Archive", "Archive", false, Vec::new()),
                page("Root", "Root", true, Vec::new()),
            ],
        }
    }

    #[test]
    fn flatten_rows_matches_nested_page_hierarchy_order_depth_and_metadata() {
        let notebook = hierarchical_notebook();

        assert_eq!(
            flatten_rows(&notebook, &SidebarExpansion::default()),
            vec![
                branch("Projects", "Projects", 0, true),
                branch("2026", "Projects/2026", 1, true),
                leaf("Q1", "Projects/2026/Q1", 2),
                leaf("Plan", "Projects/Plan", 1),
                leaf("Archive", "Archive", 0),
                leaf("Root", "Root", 0),
            ]
        );
    }

    #[test]
    fn flatten_rows_hides_descendants_of_collapsed_parent_branch() {
        let notebook = hierarchical_notebook();
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));

        assert_eq!(
            flatten_rows(&notebook, &expansion),
            vec![
                branch("Projects", "Projects", 0, false),
                leaf("Archive", "Archive", 0),
                leaf("Root", "Root", 0),
            ]
        );
    }

    #[test]
    fn flatten_rows_hides_only_descendants_of_collapsed_nested_branch() {
        let notebook = hierarchical_notebook();
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects/2026"));

        assert_eq!(
            flatten_rows(&notebook, &expansion),
            vec![
                branch("Projects", "Projects", 0, true),
                branch("2026", "Projects/2026", 1, false),
                leaf("Plan", "Projects/Plan", 1),
                leaf("Archive", "Archive", 0),
                leaf("Root", "Root", 0),
            ]
        );
    }

    #[test]
    fn flatten_rows_restores_descendants_after_expanding_branch() {
        let notebook = hierarchical_notebook();
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        expansion.toggle(Path::new("Projects"));

        assert_eq!(
            flatten_rows(&notebook, &expansion),
            flatten_rows(&notebook, &SidebarExpansion::default())
        );
    }

    #[test]
    fn flatten_rows_handles_empty_notebook() {
        let notebook = Notebook {
            root: PathBuf::from("/tmp/empty"),
            pages: Vec::new(),
        };
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Stale"));
        assert_eq!(flatten_rows(&notebook, &expansion), Vec::new());
    }

    #[test]
    fn sidebar_entries_map_visible_rows_to_page_bases_and_content_paths() {
        let notebook = hierarchical_notebook();
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        let rows = flatten_rows(&notebook, &expansion);
        let entries: Vec<_> = rows.iter().map(sidebar_entry).collect();

        assert_eq!(
            entries,
            vec![
                SidebarEntry {
                    base_path: PathBuf::from("Projects"),
                    content_path: PathBuf::from("Projects.md"),
                },
                SidebarEntry {
                    base_path: PathBuf::from("Archive"),
                    content_path: PathBuf::from("Archive.md"),
                },
                SidebarEntry {
                    base_path: PathBuf::from("Root"),
                    content_path: PathBuf::from("Root.md"),
                },
            ]
        );
        assert_eq!(page_base_at(&entries, 0), Some(PathBuf::from("Projects")));
        assert_eq!(entries[1].content_path, PathBuf::from("Archive.md"));
        assert_eq!(page_base_at(&entries, 3), None);
    }

    #[test]
    fn active_page_reveal_keeps_selection_and_context_menu_index_mapping() {
        let notebook = hierarchical_notebook();
        let mut expansion = SidebarExpansion::default();
        expansion.toggle(Path::new("Projects"));
        expansion.toggle(Path::new("Projects/2026"));

        expansion.reveal_ancestors(Path::new("Projects/2026/Q1"));
        let rows = flatten_rows(&notebook, &expansion);
        let entries: Vec<_> = rows.iter().map(sidebar_entry).collect();
        let active_index = entries
            .iter()
            .position(|entry| entry.base_path == Path::new("Projects/2026/Q1"))
            .expect("active nested page is visible after ancestor reveal");

        assert_eq!(
            entries[active_index].content_path,
            PathBuf::from("Projects/2026/Q1.md")
        );
        assert_eq!(
            page_base_at(&entries, active_index),
            Some(PathBuf::from("Projects/2026/Q1"))
        );
        assert_eq!(
            rows[active_index].depth, 2,
            "context menu row index resolves the visible nested page"
        );
    }

    #[test]
    fn disclosure_helpers_name_state_icons_and_activation_keys() {
        assert_eq!(
            disclosure_accessible_name("Projects", true),
            "Collapse Projects, expanded"
        );
        assert_eq!(
            disclosure_accessible_name("Archive", false),
            "Expand Archive, collapsed"
        );
        assert_eq!(disclosure_icon_name(true), "pan-down-symbolic");
        assert_eq!(disclosure_icon_name(false), "pan-end-symbolic");
        assert!(is_disclosure_activation_key(gtk::gdk::Key::space));
        assert!(is_disclosure_activation_key(gtk::gdk::Key::Return));
        assert!(is_disclosure_activation_key(gtk::gdk::Key::KP_Enter));
        assert!(!is_disclosure_activation_key(gtk::gdk::Key::Escape));
    }
}

#[cfg(test)]
mod pending_tests {
    use super::{SidebarExpansion, flatten_rows, sidebar_entry};
    use cartapacio::notebook::scan_notebook;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn pending_pages_appear_as_normal_rows_and_asset_folders_do_not() {
        let root =
            std::env::temp_dir().join(format!("cartapacio-sidebar-pending-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("Journal/2026/12")).unwrap();
        fs::create_dir_all(root.join("Assets")).unwrap();
        fs::write(
            root.join("Journal/2026/12/Day.md"),
            "---\nmime: application/x-cartapacio-note\ntitle: Day\n---\nBody\n",
        )
        .unwrap();
        fs::write(root.join("Assets/logo.png"), "png").unwrap();
        fs::write(root.join("Plain.md"), "# Plain markdown is not a page\n").unwrap();
        let notebook = scan_notebook(&root).unwrap();
        let rows = flatten_rows(&notebook, &SidebarExpansion::default());
        let labels: Vec<(&str, &PathBuf)> = rows
            .iter()
            .map(|row| (row.label.as_str(), &row.base_path))
            .collect();
        assert_eq!(
            labels,
            vec![
                ("Journal", &PathBuf::from("Journal")),
                ("2026", &PathBuf::from("Journal/2026")),
                ("12", &PathBuf::from("Journal/2026/12")),
                ("Day", &PathBuf::from("Journal/2026/12/Day")),
            ]
        );
        assert_eq!(
            sidebar_entry(&rows[0]).content_path,
            PathBuf::from("Journal.md")
        );
        let _ = fs::remove_dir_all(&root);
    }
}
