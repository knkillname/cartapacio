# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Primary Cartapacio window with an adaptive two-pane shell."""

from __future__ import annotations

import datetime
import errno
import os
import pathlib
import re
import tempfile
import threading
import urllib.parse
from dataclasses import dataclass
from typing import TYPE_CHECKING, cast

from gi.repository import GLib, GObject

from cartapacio import __about__
from cartapacio.application.attachments import AddAttachment, Attachment
from cartapacio.application.vault import (
    CreatePage,
    DeletePage,
    DeleteSection,
    DeletionBackup,
    MovePage,
    MoveSection,
    OperationSummary,
    RenamePage,
    RenameSection,
)
from cartapacio.autosave import Autosave
from cartapacio.backlinksdialog import BacklinksDialog
from cartapacio.bindings import Adw, Gdk, Gio, Gtk
from cartapacio.categorydialog import CategoryBrowserDialog
from cartapacio.domain.links.graph import LinkGraph
from cartapacio.domain.links.navigation import NavigationIndex, Redirect, RedirectProblem
from cartapacio.domain.pages.categories import CategoryIndex
from cartapacio.domain.pages.header import SUPPORTED_SCHEMA_VERSION
from cartapacio.domain.pages.outline import PageOutline
from cartapacio.domain.pages.page import Page
from cartapacio.domain.pages.repository import RepositoryError
from cartapacio.domain.pages.slug import PageName, Slug, VaultPath
from cartapacio.domain.pages.special import SpecialPages
from cartapacio.domain.search.index import SearchResult  # noqa: TC001
from cartapacio.domain.vaults.tree import VaultPageEntry, VaultSection, VaultTree  # noqa: TC001
from cartapacio.domain.watch import FileEvent, FileEventKind
from cartapacio.editor.view import EditorView
from cartapacio.infrastructure.filesystem.repository import (
    FileSystemPageRepository,
)
from cartapacio.infrastructure.gio.watcher import GioFileWatcher
from cartapacio.infrastructure.markdown.scanner import SourceSpanLinkScanner
from cartapacio.infrastructure.sqlite.search import SqliteSearchIndex
from cartapacio.pageinfodialog import PageInfoDetails, PageInfoDialog
from cartapacio.plugins.builtin import BuiltInPlugins
from cartapacio.plugins.host import PluginHost
from cartapacio.plugins.local import LocalPluginRepository
from cartapacio.preview.view import PreviewOptions, PreviewView
from cartapacio.settings import Appearance, CartapacioSettings
from cartapacio.specialpagesdialog import SpecialPagesDialog
from cartapacio.vaultsettings import (
    VaultSettings,
    VaultSettingsFile,
    VaultSettingsWarning,
)

_WELCOME = "welcome"
_NO_SELECTION = "no-selection"
_SECTION = "section"
_PAGE = "page"
_SEARCH = "search"
_WORD_PATTERN = re.compile(r"\w+", re.UNICODE)
_APPEARANCE_SCHEMES = {
    Appearance.FOLLOW_SYSTEM: Adw.ColorScheme.DEFAULT,
    Appearance.LIGHT: Adw.ColorScheme.FORCE_LIGHT,
    Appearance.DARK: Adw.ColorScheme.FORCE_DARK,
}
_APPEARANCES = (Appearance.FOLLOW_SYSTEM, Appearance.LIGHT, Appearance.DARK)
_ATTACHMENT_PROGRESS_THRESHOLD = 5 * 1024 * 1024
_OPERATION_PROGRESS_DELAY_MS = 3000
_MAX_SAVE_RETRIES = 3
_INVALID_REASONS = {
    "missing-header": "Missing page header",
    "malformed-header": "Malformed page header",
    "header-too-large": "Page header is too large",
    "wrong-content-type": "Wrong content type",
    "missing-field": "Missing required header field",
    "invalid-field": "Invalid header field",
    "not-markdown": "Not a Markdown page",
    "invalid-slug": "Invalid page name or path",
    "invalid-encoding": "File is not valid UTF-8",
    "unreadable": "File could not be read",
}

if TYPE_CHECKING:
    from collections.abc import Callable

    from cartapacio.plugins.api import PluginManifest
    from cartapacio.plugins.local import LocalPluginRecord


@dataclass(slots=True)
class UndoEntry:
    """A session-scoped operation that can be reversed."""

    message: str
    target_key: str | None
    operation: Callable[[Callable[[int, int], None]], OperationSummary]
    cleanup: Callable[[], None] | None = None


class SidebarNode(GObject.Object):
    """One section or page row in the sidebar tree."""

    __gtype_name__ = "CartapacioSidebarNode"

    def __init__(
        self,
        name: str,
        key: str,
        *,
        is_section: bool,
        parent: SidebarNode | None = None,
        page: Page | None = None,
    ) -> None:
        """Store the row identity and create its child store."""
        super().__init__()
        self.name = name
        self.key = key
        self.is_section = is_section
        self.parent = parent
        self.page = page
        self.icon_name = "folder-symbolic" if is_section else "text-x-generic-symbolic"
        self.children: Gio.ListStore = Gio.ListStore.new(SidebarNode)


class CartapacioWindow(Adw.ApplicationWindow):
    """Primary application window with a sidebar and a content pane."""

    def __init__(
        self,
        application: Adw.Application,
        settings: CartapacioSettings,
        vault: pathlib.Path | None = None,
    ) -> None:
        """Build the adaptive layout, actions, and stored state."""
        super().__init__(application=application, title="Cartapacio")
        self._settings = settings
        self._vault: pathlib.Path | None = None
        self.set_default_size(settings.width, settings.height)
        if settings.maximized:
            self.maximize()

        self._sidebar_page = self._build_sidebar()
        self._content_page = self._build_content()
        self._split_view = self._build_split_view()
        self.set_content(self._split_view)
        self._install_breakpoints()

        self._install_actions()
        self.connect("close-request", self._on_close_request)
        self.connect("destroy", self._on_destroy)
        self._show_welcome()
        if vault is not None:
            self.set_vault(vault)

    def _build_sidebar(self) -> Adw.NavigationPage:
        """Build the sidebar header and page tree."""
        self._build_sidebar_header()
        self._build_sidebar_list()
        self._build_sidebar_context()
        sidebar_toolbar = Adw.ToolbarView()
        sidebar_toolbar.add_top_bar(self._sidebar_header)
        sidebar_toolbar.set_content(self._sidebar_stack)
        return Adw.NavigationPage(child=sidebar_toolbar, title="Sidebar")

    def _build_sidebar_header(self) -> None:
        """Build the sidebar title and primary menu."""
        self._sidebar_title = Adw.WindowTitle(title="Cartapacio")
        self._sidebar_header = Adw.HeaderBar()
        self._sidebar_header.set_title_widget(self._sidebar_title)
        self._primary_menu = self._build_primary_menu()
        self._primary_menu_button = Gtk.MenuButton(icon_name="open-menu-symbolic")
        self._primary_menu_button.set_tooltip_text("Main Menu")
        self._primary_menu_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Main Menu"],
        )
        self._primary_menu_button.set_menu_model(self._primary_menu)
        self._sidebar_header.pack_end(self._primary_menu_button)

    def _build_sidebar_list(self) -> None:
        """Build the sidebar list, selection, and view state."""
        self._sidebar_empty = Adw.StatusPage(
            icon_name="folder-symbolic",
            title="No Wiki Folder",
            description="Open a Wiki Folder to browse pages.",
        )
        self._sidebar_list = Gtk.ListView()
        self._sidebar_list.add_css_class("navigation-sidebar")
        self._sidebar_list.set_focusable(True)
        self._sidebar_list.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Pages"],
        )
        factory = Gtk.SignalListItemFactory()
        factory.connect("setup", self._setup_sidebar_item)
        factory.connect("bind", self._bind_sidebar_item)
        self._sidebar_list.set_factory(factory)
        self._sidebar_selection = Gtk.SingleSelection()
        self._sidebar_selection.set_autoselect(False)
        self._sidebar_selection.connect("selection-changed", self._on_selection_changed)
        self._sidebar_list.set_model(self._sidebar_selection)
        self._sidebar_stack = Gtk.Stack()
        self._sidebar_stack.add_named(self._sidebar_empty, "empty")
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(self._sidebar_list)
        self._sidebar_stack.add_named(scrolled, "list")
        self._sidebar_stack.set_visible_child_name("empty")
        self._init_sidebar_state()

    def _init_sidebar_state(self) -> None:
        """Initialize the sidebar, history, search, and dialog state."""
        self._sidebar_root = Gio.ListStore.new(SidebarNode)
        self._tree_model: Gtk.TreeListModel | None = None
        self._watched_rows: set[int] = set()
        self._history: list[SidebarNode] = []
        self._history_index = -1
        self._current_node: SidebarNode | None = None
        self._edit_baseline: str | None = None
        self._edit_created_slug: Slug | None = None
        self._edit_origin_key: str | None = None
        self._nodes_by_key: dict[str, SidebarNode] = {}
        self._pages: list[Page] = []
        self._link_graph: LinkGraph | None = None
        self._navigation: NavigationIndex | None = None
        self._categories: CategoryIndex | None = None
        self._categories_dialog: CategoryBrowserDialog | None = None
        self._special_pages_dialog: SpecialPagesDialog | None = None
        self._search_index: SqliteSearchIndex | None = None
        self._search_timeout_id = 0
        self._search_open = False
        self._search_previous_state: str | None = None
        self._search_rows: dict[str, SearchResult] = {}
        self._search_all_results: tuple[SearchResult, ...] = ()
        self._search_text = ""
        self._search_category_keys: list[str | None] = [None]
        self._context_menu_model: Gio.MenuModel | None = None
        self._ignored_paths: list[str] = []
        self._vault_settings: VaultSettings | None = None
        self._vault_settings_warnings: tuple[VaultSettingsWarning, ...] = ()
        self._collision_paths: list[str] = []
        self._invalid_entries: list[tuple[str, str]] = []
        self._invalid_dialog: Adw.AlertDialog | None = None
        self._init_dialog_state()

    def _init_dialog_state(self) -> None:
        """Initialize preferences, About, and document dialog state."""
        self._preferences_dialog: Adw.PreferencesDialog | None = None
        self._appearance_combo: Adw.ComboRow | None = None
        self._wiki_path_row: Adw.ActionRow | None = None
        self._invalid_row: Adw.ActionRow | None = None
        self._about_dialog: Adw.AboutDialog | None = None
        self._shortcuts_dialog: Adw.ShortcutsDialog | None = None
        self._shortcuts_items: list[Adw.ShortcutsItem] = []
        self._new_page_dialog: Adw.Dialog | None = None
        self._new_page_name_entry: Gtk.Entry | None = None
        self._new_page_location_combo: Adw.ComboRow | None = None
        self._new_page_create_button: Gtk.Button | None = None
        self._new_page_preview: Gtk.Label | None = None
        self._new_page_error: Gtk.Label | None = None
        self._new_page_parent: Slug | None = None
        self._new_page_locations: list[Slug | None] = []
        self._rename_page_dialog: Adw.Dialog | None = None
        self._rename_page_name_entry: Gtk.Entry | None = None
        self._rename_page_preview: Gtk.Label | None = None
        self._rename_page_impact: Gtk.Label | None = None
        self._rename_page_error: Gtk.Label | None = None
        self._rename_page_button: Gtk.Button | None = None
        self._rename_page_source: Slug | None = None
        self._move_page_dialog: Adw.Dialog | None = None
        self._move_page_location_combo: Adw.ComboRow | None = None
        self._move_page_preview: Gtk.Label | None = None
        self._move_page_impact: Gtk.Label | None = None
        self._move_page_error: Gtk.Label | None = None
        self._move_page_button: Gtk.Button | None = None
        self._move_page_source: Slug | None = None
        self._move_page_destinations: list[Slug | None] = []
        self._section_dialog: Adw.Dialog | None = None
        self._section_dialog_mode: str = "rename"
        self._section_dialog_source: VaultPath | None = None
        self._section_name_entry: Gtk.Entry | None = None
        self._section_location_combo: Adw.ComboRow | None = None
        self._section_preview: Gtk.Label | None = None
        self._section_impact: Gtk.Label | None = None
        self._section_error: Gtk.Label | None = None
        self._section_button: Gtk.Button | None = None
        self._section_destinations: list[VaultPath | None] = []
        self._delete_dialog: Adw.AlertDialog | None = None
        self._delete_mode: str = "page"
        self._delete_source: Slug | VaultPath | None = None
        self._attachment_progress_used = False
        self._attachment_dialog: Gtk.FileDialog | None = None
        self._init_link_state()
        self._init_plugin_dialog_state()
        self._init_operation_state()

    def _init_link_state(self) -> None:
        """Initialize the link and navigation dialogs."""
        self._links_dialog: BacklinksDialog | None = None
        self._page_info_dialog: PageInfoDialog | None = None
        self._redirect_dialog: Adw.AlertDialog | None = None

    def _init_plugin_dialog_state(self) -> None:
        """Initialize the per-vault plugin settings state."""
        self._vault_settings_dialog: Adw.PreferencesDialog | None = None
        self._plugin_switch_rows: dict[str, Adw.SwitchRow] = {}
        self._plugin_manifests: dict[str, PluginManifest] = {}
        self._plugin_diagnostics_row: Adw.ActionRow | None = None
        self._plugin_diagnostics_button: Gtk.Button | None = None
        self._plugin_diagnostics_dialog: Adw.AlertDialog | None = None
        self._local_plugins = LocalPluginRepository()
        self._local_records: tuple[LocalPluginRecord, ...] = ()
        self._local_loaded: dict[str, LocalPluginRecord] = {}
        self._local_group: Adw.PreferencesGroup | None = None
        self._local_switch_rows: dict[str, Adw.SwitchRow] = {}
        self._local_empty_row: Adw.ActionRow | None = None
        self._plugin_consent_dialog: Adw.AlertDialog | None = None
        self._plugin_remove_dialog: Adw.AlertDialog | None = None
        self._install_dialog: Gtk.FileDialog | None = None

    def _init_operation_state(self) -> None:
        """Initialize rewrite progress and feedback state."""
        self._operation_progress_delay = _OPERATION_PROGRESS_DELAY_MS
        self._operation_progress_timeout = 0
        self._operation_progress_used = False
        self._operation_busy = False
        self._last_operation_summary: OperationSummary | None = None
        self._unmanaged_dialog: Adw.AlertDialog | None = None
        self._save_details_dialog: Adw.AlertDialog | None = None
        self._last_save_error: Exception | None = None
        self._last_save_error_kind = ""
        self._save_retry_id = 0
        self._save_retry_count = 0
        self._pending_undo: UndoEntry | None = None
        self._last_undo: UndoEntry | None = None
        self._undo_toast: Adw.Toast | None = None

    def _build_sidebar_context(self) -> None:
        """Build the sidebar context menu and input controllers."""
        self._sidebar_context = Gtk.PopoverMenu()
        self._sidebar_context.set_has_arrow(False)
        sidebar_click = Gtk.GestureClick()
        sidebar_click.set_button(Gdk.BUTTON_SECONDARY)
        sidebar_click.connect("pressed", self._on_sidebar_context_click)
        self._sidebar_list.add_controller(sidebar_click)
        sidebar_keys = Gtk.EventControllerKey()
        sidebar_keys.connect("key-pressed", self._on_sidebar_key)
        self._sidebar_list.add_controller(sidebar_keys)

    def _build_content(self) -> Adw.NavigationPage:
        """Build the content header and placeholder stack."""
        self._content_title = Adw.WindowTitle(title="Cartapacio")
        self._content_header = Adw.HeaderBar()
        self._content_header.set_title_widget(self._content_title)
        self._build_header_controls()
        self._build_content_stack()
        self._build_search_bar()
        self._watcher: GioFileWatcher | None = None
        self._conflict_path: str | None = None
        self._conflict_dialog: Adw.AlertDialog | None = None
        self._invalid_banner = Adw.Banner(
            title="Invalid Files",
            button_label="Review",
            revealed=False,
        )
        self._invalid_banner.connect(
            "button-clicked",
            lambda _banner: self.review_invalid_files(),
        )
        self._conflict_banner = Adw.Banner(
            title="Page Changed on Disk",
            button_label="Review",
            revealed=False,
        )
        self._conflict_banner.connect(
            "button-clicked",
            self._on_conflict_review,
        )
        self._newer_schema_banner = Adw.Banner(
            title="Newer Page Format",
            button_label="Details",
            revealed=False,
        )
        self._newer_schema_banner.connect(
            "button-clicked",
            lambda _banner: self.show_schema_details(),
        )
        self._schema_dialog: Adw.AlertDialog | None = None
        self._read_only_banner = Adw.Banner(
            title="This page is read-only",
            revealed=False,
        )
        self._banner = Adw.Banner(
            title="Could Not Save Page",
            button_label="Retry",
            revealed=False,
        )
        self._banner.connect("button-clicked", self._on_save_banner_clicked)
        self._operation_progress = Gtk.ProgressBar(visible=False)
        self._operation_progress.set_margin_start(12)
        self._operation_progress.set_margin_end(12)
        self._attachment_progress = Gtk.ProgressBar(visible=False)
        self._attachment_progress.set_margin_start(12)
        self._attachment_progress.set_margin_end(12)
        content_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        content_box.append(self._invalid_banner)
        content_box.append(self._conflict_banner)
        content_box.append(self._newer_schema_banner)
        content_box.append(self._read_only_banner)
        content_box.append(self._banner)
        content_box.append(self._operation_progress)
        content_box.append(self._attachment_progress)
        content_box.append(self._toast_overlay)
        content_toolbar = Adw.ToolbarView()
        content_toolbar.add_top_bar(self._content_header)
        content_toolbar.add_top_bar(self._search_bar)
        content_toolbar.set_content(content_box)
        return Adw.NavigationPage(child=content_toolbar, title="Content")

    def _build_header_controls(self) -> None:
        """Build the navigation and page controls in the content header."""
        self._sidebar_toggle = self._icon_button(
            "sidebar-show-symbolic",
            "Show sidebar",
        )
        self._sidebar_toggle.connect(
            "clicked",
            lambda _button: self._split_view.set_show_content(False),
        )
        self._back_button = self._icon_button("go-previous-symbolic", "Go back")
        self._back_button.connect("clicked", lambda _button: self._go_back())
        self._forward_button = self._icon_button("go-next-symbolic", "Go forward")
        self._forward_button.connect("clicked", lambda _button: self._go_forward())
        self._back_button.set_sensitive(False)
        self._forward_button.set_sensitive(False)
        self._content_header.pack_start(self._sidebar_toggle)
        self._content_header.pack_start(self._back_button)
        self._content_header.pack_start(self._forward_button)
        self._edit_toggle = Gtk.ToggleButton(icon_name="text-editor-symbolic")
        self._edit_toggle.set_tooltip_text("Edit")
        self._edit_toggle.update_property([Gtk.AccessibleProperty.LABEL], ["Edit"])
        self._edit_toggle.set_sensitive(False)
        self._edit_toggle.connect("toggled", self._on_edit_toggled)
        self._discard_button = Gtk.Button(label="Discard")
        self._discard_button.set_tooltip_text("Discard changes from this edit")
        self._discard_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Discard changes"],
        )
        self._discard_button.set_visible(False)
        self._discard_button.connect("clicked", self._on_discard_clicked)
        self._search_button = self._icon_button("system-search-symbolic", "Search")
        self._search_button.set_action_name("win.search")
        self._menu_button = Gtk.MenuButton(icon_name="open-menu-symbolic")
        self._menu_button.set_tooltip_text("Page menu")
        self._menu_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Page menu"],
        )
        self._menu_button.set_menu_model(self._build_page_menu())
        self._content_primary_menu_button = Gtk.MenuButton(
            icon_name="open-menu-symbolic",
            visible=False,
        )
        self._content_primary_menu_button.set_tooltip_text("Main Menu")
        self._content_primary_menu_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Main Menu"],
        )
        self._content_primary_menu_button.set_menu_model(
            self._build_primary_menu(),
        )
        self._new_page_button = Gtk.Button(label="New Page")
        self._new_page_button.set_action_name("win.new-page")
        self._new_page_button.set_visible(False)
        self._new_page_button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["New Page"],
        )
        self._content_header.pack_end(self._menu_button)
        self._content_header.pack_end(self._search_button)
        self._content_header.pack_end(self._edit_toggle)
        self._content_header.pack_end(self._discard_button)
        self._content_header.pack_end(self._new_page_button)
        self._content_header.pack_end(self._content_primary_menu_button)

    def _build_content_stack(self) -> None:
        """Build the placeholder and preview stack wrapped in a toast overlay."""
        self._content_stack = Gtk.Stack()
        self._content_stack.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Page content"],
        )
        self._welcome_page = self._build_welcome_page()
        self._no_selection_page = self._build_placeholder(
            icon_name="page-symbolic",
            title="No Page Selected",
            description="Choose a page from the sidebar.",
        )
        self._section_page = self._build_section_view()
        self._preview_view = PreviewView(
            self._on_preview_internal,
            self._on_preview_external,
            on_category=self._show_category,
        )
        self._editor_view = EditorView()
        self._editor_view.view.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Markdown source"],
        )
        self._preview_view.webview.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Rendered page"],
        )
        self._page_stack = Gtk.Stack()
        self._page_stack.add_named(self._preview_view, "preview")
        self._page_stack.add_named(self._editor_view, "edit")
        self._page_page = self._page_stack
        self._page_clamp = Adw.Clamp()
        self._page_clamp.set_maximum_size(1000)
        self._page_clamp.set_tightening_threshold(800)
        self._page_clamp.set_child(self._page_stack)
        for widget in (self._page_stack, self._editor_view, self._preview_view):
            widget.add_controller(self._build_attachment_drop())
        self._editor_view.connect_changed(self._on_editor_changed)
        self._autosave = Autosave(
            self._save_document,
            on_error=self._on_autosave_error,
            on_saved=self._on_autosave_saved,
        )
        self._style_manager = Adw.StyleManager.get_default()
        self._style_manager_handler = self._style_manager.connect(
            "notify::dark",
            self._on_preview_appearance_changed,
        )
        self._gtk_settings_handler = 0
        gtk_settings = Gtk.Settings.get_default()
        if gtk_settings is not None:
            self._gtk_settings_handler = gtk_settings.connect(
                "notify::gtk-theme-name",
                self._on_preview_appearance_changed,
            )
        self._content_stack.add_named(self._welcome_page, _WELCOME)
        self._content_stack.add_named(self._no_selection_page, _NO_SELECTION)
        self._content_stack.add_named(self._section_page, _SECTION)
        self._content_stack.add_named(self._page_clamp, _PAGE)
        self._search_page = self._build_search_page()
        self._search_surface = self._build_search_surface()
        self._content_stack.add_named(self._search_surface, _SEARCH)
        self._toast_overlay = Adw.ToastOverlay()
        self._toast_overlay.set_child(self._content_stack)
        self._last_toast: str | None = None

    def _build_search_bar(self) -> None:
        """Build the content search bar and entry."""
        self._search_entry = Gtk.SearchEntry()
        self._search_entry.set_focusable(True)
        self._search_entry.set_placeholder_text("Search pages")
        self._search_entry.connect("search-changed", self._on_search_changed)
        self._search_entry.connect("activate", self._on_search_activate)
        self._search_entry.connect("stop-search", self._on_stop_search)
        self._search_bar = Gtk.SearchBar()
        self._search_bar.set_property("search-mode-enabled", False)
        self._search_bar.connect_entry(self._search_entry)
        self._search_bar.set_child(self._search_entry)
        self._search_bar.connect(
            "notify::search-mode-enabled",
            self._on_search_mode_changed,
        )

    def _build_search_page(self) -> Gtk.Stack:
        """Build the search results stack."""
        self._search_results = Gtk.ListBox()
        self._search_results.add_css_class("boxed-list")
        self._search_results.set_focusable(True)
        self._search_results.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Search results"],
        )
        self._search_results.connect(
            "row-activated",
            self._on_search_row_activated,
        )
        clamp = Adw.Clamp()
        clamp.set_child(self._search_results)
        clamp.set_margin_top(24)
        clamp.set_margin_start(24)
        clamp.set_margin_end(24)
        clamp.set_margin_bottom(24)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(clamp)
        self._search_empty = Adw.StatusPage(
            icon_name="system-search-symbolic",
            title="No Results",
            description="Try a different search.",
        )
        stack = Gtk.Stack()
        stack.add_named(self._search_empty, "empty")
        stack.add_named(scrolled, "list")
        stack.set_visible_child_name("empty")
        return stack

    def _build_search_surface(self) -> Gtk.Widget:
        """Wrap the search stack with its category filter."""
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self._search_filter_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        self._search_filter_row.set_margin_top(12)
        self._search_filter_row.set_margin_start(24)
        self._search_filter_row.set_margin_end(24)
        label = Gtk.Label(label="Category")
        label.add_css_class("dim-label")
        self._search_category_filter = Gtk.DropDown(
            model=Gtk.StringList.new(["All categories"]),
        )
        self._search_category_filter.set_enable_search(False)
        self._search_category_filter.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Filter by category"],
        )
        self._search_filter_handler = self._search_category_filter.connect(
            "notify::selected",
            self._on_search_category_changed,
        )
        self._search_filter_row.append(label)
        self._search_filter_row.append(self._search_category_filter)
        self._search_filter_row.set_visible(False)
        box.append(self._search_filter_row)
        box.append(self._search_page)
        return box

    @staticmethod
    def _icon_button(icon_name: str, tooltip: str) -> Gtk.Button:
        """Build an icon button with a tooltip and accessible name."""
        button = Gtk.Button(icon_name=icon_name)
        button.set_tooltip_text(tooltip)
        button.update_property([Gtk.AccessibleProperty.LABEL], [tooltip])
        return button

    @staticmethod
    def _build_primary_menu() -> Gio.Menu:
        """Build the primary menu shown above the sidebar."""
        menu = Gio.Menu()
        menu.append("Categories", "win.categories")
        menu.append("Special Pages", "win.special-pages")
        menu.append("Random Page", "win.random-page")
        menu.append("Wiki Folder Settings", "win.wiki-settings")
        menu.append("Preferences", "win.preferences")
        menu.append("Keyboard Shortcuts", "win.shortcuts")
        information = Gio.Menu()
        information.append("Help", "win.help")
        information.append("About Cartapacio", "win.about")
        menu.append_section(None, information)
        return menu

    @staticmethod
    def _build_page_menu() -> Gio.Menu:
        """Build the page actions used by the header and context menu."""
        menu = Gio.Menu()
        menu.append("New Child Page…", "win.new-child-page")
        edit = Gio.Menu()
        edit.append("Rename…", "win.rename-page")
        edit.append("Move…", "win.move-page")
        menu.append_section(None, edit)
        attachment = Gio.Menu()
        attachment.append("Add Attachment…", "win.add-attachment")
        attachment.append("Copy Link", "win.copy-link")
        menu.append_section(None, attachment)
        navigation = Gio.Menu()
        navigation.append("Page Information", "win.page-info")
        navigation.append("What Links Here", "win.what-links-here")
        menu.append_section(None, navigation)
        danger = Gio.Menu()
        danger.append("Delete…", "win.delete-page")
        menu.append_section(None, danger)
        return menu

    @staticmethod
    def _build_section_menu() -> Gio.Menu:
        """Build the section actions used by the context menu."""
        menu = Gio.Menu()
        menu.append("New Page…", "win.new-page")
        edit = Gio.Menu()
        edit.append("Rename Section…", "win.rename-section")
        edit.append("Move Section…", "win.move-section")
        menu.append_section(None, edit)
        danger = Gio.Menu()
        danger.append("Delete Section…", "win.delete-section")
        menu.append_section(None, danger)
        return menu

    def _build_section_view(self) -> Gtk.Stack:
        """Build the section overview stack."""
        self._section_empty = Adw.StatusPage(
            icon_name="folder-symbolic",
            title="Empty Section",
            description="Create a page to get started.",
        )
        self._section_list = Gtk.ListBox()
        self._section_list.add_css_class("boxed-list")
        self._section_list.set_focusable(True)
        self._section_list.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Section contents"],
        )
        self._section_list.connect("row-activated", self._on_section_row_activated)
        self._section_rows: dict[str, SidebarNode] = {}
        self._section_context = Gtk.PopoverMenu()
        self._section_context.set_has_arrow(False)
        section_click = Gtk.GestureClick()
        section_click.set_button(Gdk.BUTTON_SECONDARY)
        section_click.connect("pressed", self._on_section_context_click)
        self._section_list.add_controller(section_click)
        section_keys = Gtk.EventControllerKey()
        section_keys.connect("key-pressed", self._on_section_key)
        self._section_list.add_controller(section_keys)
        clamp = Adw.Clamp()
        clamp.set_child(self._section_list)
        clamp.set_margin_top(24)
        clamp.set_margin_start(24)
        clamp.set_margin_end(24)
        clamp.set_margin_bottom(24)
        scrolled = Gtk.ScrolledWindow(vexpand=True)
        scrolled.set_child(clamp)
        stack = Gtk.Stack()
        stack.add_named(self._section_empty, "empty")
        stack.add_named(scrolled, "list")
        stack.set_visible_child_name("empty")
        return stack

    def _install_breakpoints(self) -> None:
        """Install narrow and wide responsive breakpoints."""
        narrow = Adw.Breakpoint.new(
            Adw.BreakpointCondition.parse("max-width: 500px"),
        )
        narrow.add_setter(self._split_view, "collapsed", True)
        narrow.add_setter(self._content_primary_menu_button, "visible", True)
        narrow.add_setter(self._sidebar_toggle, "visible", True)
        narrow.add_setter(self._back_button, "visible", False)
        narrow.add_setter(self._forward_button, "visible", False)
        self.add_breakpoint(narrow)
        wide = Adw.Breakpoint.new(
            Adw.BreakpointCondition.parse("min-width: 501px"),
        )
        wide.add_setter(self._split_view, "collapsed", False)
        wide.add_setter(self._content_primary_menu_button, "visible", False)
        wide.add_setter(self._sidebar_toggle, "visible", False)
        wide.add_setter(self._back_button, "visible", True)
        wide.add_setter(self._forward_button, "visible", True)
        self.add_breakpoint(wide)

    def _build_split_view(self) -> Adw.NavigationSplitView:
        """Build the adaptive two-pane container."""
        split_view = Adw.NavigationSplitView()
        split_view.set_min_sidebar_width(220)
        split_view.set_max_sidebar_width(320)
        split_view.set_sidebar(self._sidebar_page)
        split_view.set_content(self._content_page)
        return split_view

    @property
    def header_bar(self) -> Adw.HeaderBar:
        """Return the content header bar."""
        return self._content_header

    @property
    def status_page(self) -> Adw.StatusPage:
        """Return the welcome placeholder."""
        return self._welcome_page

    @property
    def split_view(self) -> Adw.NavigationSplitView:
        """Return the adaptive split view."""
        return self._split_view

    @property
    def page_clamp(self) -> Adw.Clamp:
        """Return the content-width clamp."""
        return self._page_clamp

    @property
    def content_primary_menu_button(self) -> Gtk.MenuButton:
        """Return the narrow-layout primary menu button."""
        return self._content_primary_menu_button

    @property
    def content_stack(self) -> Gtk.Stack:
        """Return the content placeholder stack."""
        return self._content_stack

    @property
    def welcome_page(self) -> Adw.StatusPage:
        """Return the welcome page."""
        return self._welcome_page

    @property
    def no_selection_page(self) -> Adw.StatusPage:
        """Return the no-selection page."""
        return self._no_selection_page

    @property
    def section_page(self) -> Gtk.Stack:
        """Return the section overview stack."""
        return self._section_page

    @property
    def section_list(self) -> Gtk.ListBox:
        """Return the section overview list."""
        return self._section_list

    @property
    def new_page_button(self) -> Gtk.Button:
        """Return the section New Page button."""
        return self._new_page_button

    @property
    def page_page(self) -> Gtk.Stack:
        """Return the preview/editor page stack."""
        return self._page_stack

    @property
    def preview_view(self) -> PreviewView:
        """Return the page preview view."""
        return self._preview_view

    @property
    def editor_view(self) -> EditorView:
        """Return the Markdown source editor."""
        return self._editor_view

    @property
    def banner(self) -> Adw.Banner:
        """Return the save-failure banner."""
        return self._banner

    @property
    def autosave(self) -> Autosave:
        """Return the debounced autosave controller."""
        return self._autosave

    @property
    def toast_overlay(self) -> Adw.ToastOverlay:
        """Return the toast overlay around the content stack."""
        return self._toast_overlay

    @property
    def last_toast(self) -> str | None:
        """Return the last toast message, if any."""
        return self._last_toast

    @property
    def sidebar_toggle(self) -> Gtk.Button:
        """Return the sidebar visibility button."""
        return self._sidebar_toggle

    @property
    def content_title(self) -> Adw.WindowTitle:
        """Return the content window title."""
        return self._content_title

    @property
    def back_button(self) -> Gtk.Button:
        """Return the history back button."""
        return self._back_button

    @property
    def forward_button(self) -> Gtk.Button:
        """Return the history forward button."""
        return self._forward_button

    @property
    def edit_toggle(self) -> Gtk.ToggleButton:
        """Return the edit/preview toggle."""
        return self._edit_toggle

    @property
    def discard_button(self) -> Gtk.Button:
        """Return the edit-session Discard button."""
        return self._discard_button

    @property
    def search_button(self) -> Gtk.Button:
        """Return the search button."""
        return self._search_button

    @property
    def search_bar(self) -> Gtk.SearchBar:
        """Return the content search bar."""
        return self._search_bar

    @property
    def search_entry(self) -> Gtk.SearchEntry:
        """Return the search entry."""
        return self._search_entry

    @property
    def search_results(self) -> Gtk.ListBox:
        """Return the search results list."""
        return self._search_results

    @property
    def search_page(self) -> Gtk.Stack:
        """Return the search results stack."""
        return self._search_page

    @property
    def search_active(self) -> bool:
        """Return whether search is open."""
        return self._search_open

    @property
    def search_result_count(self) -> int:
        """Return the number of visible search results."""
        return len(self._search_rows)

    @property
    def preferences_dialog(self) -> Adw.PreferencesDialog | None:
        """Return the last opened preferences dialog."""
        return self._preferences_dialog

    @property
    def vault_settings_dialog(self) -> Adw.PreferencesDialog | None:
        """Return the last opened Wiki Folder Settings dialog."""
        return self._vault_settings_dialog

    @property
    def links_dialog(self) -> BacklinksDialog | None:
        """Return the last opened What Links Here dialog."""
        return self._links_dialog

    @property
    def page_info_dialog(self) -> PageInfoDialog | None:
        """Return the last opened Page Information dialog."""
        return self._page_info_dialog

    @property
    def link_graph(self) -> LinkGraph | None:
        """Return the graph for the current vault."""
        return self._link_graph

    @property
    def navigation(self) -> NavigationIndex | None:
        """Return alias and redirect lookups for the current vault."""
        return self._navigation

    @property
    def redirect_dialog(self) -> Adw.AlertDialog | None:
        """Return the last redirect problem dialog."""
        return self._redirect_dialog

    @property
    def categories(self) -> CategoryIndex | None:
        """Return the category index for the current vault."""
        return self._categories

    @property
    def categories_dialog(self) -> CategoryBrowserDialog | None:
        """Return the last category browser dialog."""
        return self._categories_dialog

    @property
    def special_pages_dialog(self) -> SpecialPagesDialog | None:
        """Return the last Special pages dialog."""
        return self._special_pages_dialog

    @property
    def search_category_filter(self) -> Gtk.DropDown:
        """Return the search category filter."""
        return self._search_category_filter

    @property
    def search_filter_row(self) -> Gtk.Box:
        """Return the row that holds the search category filter."""
        return self._search_filter_row

    @property
    def plugin_switch_rows(self) -> dict[str, Adw.SwitchRow]:
        """Return the plugin switches keyed by plugin identifier."""
        return self._plugin_switch_rows

    @property
    def plugin_diagnostics_row(self) -> Adw.ActionRow | None:
        """Return the diagnostics row from the settings dialog."""
        return self._plugin_diagnostics_row

    @property
    def plugin_diagnostics_button(self) -> Gtk.Button | None:
        """Return the diagnostics action button."""
        return self._plugin_diagnostics_button

    @property
    def local_switch_rows(self) -> dict[str, Adw.SwitchRow]:
        """Return local plugin switches keyed by plugin identifier."""
        return self._local_switch_rows

    @property
    def local_records(self) -> tuple[LocalPluginRecord, ...]:
        """Return every discovered local plugin record."""
        return self._local_records

    @property
    def plugin_consent_dialog(self) -> Adw.AlertDialog | None:
        """Return the last local plugin consent dialog."""
        return self._plugin_consent_dialog

    @property
    def plugin_remove_dialog(self) -> Adw.AlertDialog | None:
        """Return the last local plugin removal dialog."""
        return self._plugin_remove_dialog

    @property
    def install_dialog(self) -> Gtk.FileDialog | None:
        """Return the last local plugin folder chooser."""
        return self._install_dialog

    @property
    def plugin_diagnostics_dialog(self) -> Adw.AlertDialog | None:
        """Return the last opened plugin diagnostics dialog."""
        return self._plugin_diagnostics_dialog

    @property
    def appearance_combo(self) -> Adw.ComboRow | None:
        """Return the appearance combo row."""
        return self._appearance_combo

    @property
    def wiki_path_row(self) -> Adw.ActionRow | None:
        """Return the current Wiki Folder row."""
        return self._wiki_path_row

    @property
    def invalid_row(self) -> Adw.ActionRow | None:
        """Return the invalid-files row."""
        return self._invalid_row

    @property
    def invalid_banner(self) -> Adw.Banner:
        """Return the invalid-files banner."""
        return self._invalid_banner

    @property
    def invalid_dialog(self) -> Adw.AlertDialog | None:
        """Return the invalid-files review dialog."""
        return self._invalid_dialog

    @property
    def invalid_entries(self) -> list[tuple[str, str]]:
        """Return invalid paths and reasons."""
        return list(self._invalid_entries)

    @property
    def node_keys(self) -> list[str]:
        """Return the keys of every current sidebar node."""
        return sorted(self._nodes_by_key)

    @property
    def about_dialog(self) -> Adw.AboutDialog | None:
        """Return the About dialog."""
        return self._about_dialog

    @property
    def shortcuts_dialog(self) -> Adw.ShortcutsDialog | None:
        """Return the keyboard shortcuts dialog."""
        return self._shortcuts_dialog

    @property
    def shortcuts_items(self) -> list[Adw.ShortcutsItem]:
        """Return the shortcut items shown in the dialog."""
        return list(self._shortcuts_items)

    @property
    def new_page_dialog(self) -> Adw.Dialog | None:
        """Return the New Page dialog."""
        return self._new_page_dialog

    @property
    def new_page_name_entry(self) -> Gtk.Entry | None:
        """Return the New Page name entry."""
        return self._new_page_name_entry

    @property
    def new_page_location_combo(self) -> Adw.ComboRow | None:
        """Return the New Page location picker."""
        return self._new_page_location_combo

    @property
    def new_page_create_button(self) -> Gtk.Button | None:
        """Return the New Page Create button."""
        return self._new_page_create_button

    @property
    def new_page_preview(self) -> Gtk.Label | None:
        """Return the New Page path preview."""
        return self._new_page_preview

    @property
    def new_page_error(self) -> Gtk.Label | None:
        """Return the New Page validation message."""
        return self._new_page_error

    @property
    def rename_page_dialog(self) -> Adw.Dialog | None:
        """Return the Rename Page dialog."""
        return self._rename_page_dialog

    @property
    def rename_page_name_entry(self) -> Gtk.Entry | None:
        """Return the Rename Page name entry."""
        return self._rename_page_name_entry

    @property
    def rename_page_preview(self) -> Gtk.Label | None:
        """Return the Rename Page path preview."""
        return self._rename_page_preview

    @property
    def rename_page_impact(self) -> Gtk.Label | None:
        """Return the Rename Page impact summary."""
        return self._rename_page_impact

    @property
    def rename_page_error(self) -> Gtk.Label | None:
        """Return the Rename Page validation message."""
        return self._rename_page_error

    @property
    def rename_page_button(self) -> Gtk.Button | None:
        """Return the Rename Page Rename button."""
        return self._rename_page_button

    @property
    def move_page_dialog(self) -> Adw.Dialog | None:
        """Return the Move Page dialog."""
        return self._move_page_dialog

    @property
    def move_page_location_combo(self) -> Adw.ComboRow | None:
        """Return the Move Page destination picker."""
        return self._move_page_location_combo

    @property
    def move_page_preview(self) -> Gtk.Label | None:
        """Return the Move Page path preview."""
        return self._move_page_preview

    @property
    def move_page_impact(self) -> Gtk.Label | None:
        """Return the Move Page impact summary."""
        return self._move_page_impact

    @property
    def move_page_error(self) -> Gtk.Label | None:
        """Return the Move Page validation message."""
        return self._move_page_error

    @property
    def move_page_button(self) -> Gtk.Button | None:
        """Return the Move Page Move button."""
        return self._move_page_button

    @property
    def section_dialog(self) -> Adw.Dialog | None:
        """Return the section rename or move dialog."""
        return self._section_dialog

    @property
    def section_name_entry(self) -> Gtk.Entry | None:
        """Return the section name entry."""
        return self._section_name_entry

    @property
    def section_location_combo(self) -> Adw.ComboRow | None:
        """Return the section destination picker."""
        return self._section_location_combo

    @property
    def section_preview(self) -> Gtk.Label | None:
        """Return the section path preview."""
        return self._section_preview

    @property
    def section_impact(self) -> Gtk.Label | None:
        """Return the section impact summary."""
        return self._section_impact

    @property
    def section_error(self) -> Gtk.Label | None:
        """Return the section validation message."""
        return self._section_error

    @property
    def section_button(self) -> Gtk.Button | None:
        """Return the section Rename or Move button."""
        return self._section_button

    @property
    def delete_dialog(self) -> Adw.AlertDialog | None:
        """Return the delete confirmation dialog."""
        return self._delete_dialog

    @property
    def attachment_progress(self) -> Gtk.ProgressBar:
        """Return the large-attachment progress bar."""
        return self._attachment_progress

    @property
    def attachment_progress_used(self) -> bool:
        """Return whether the progress bar was used for the last copy."""
        return self._attachment_progress_used

    @property
    def attachment_dialog(self) -> Gtk.FileDialog | None:
        """Return the last attachment file dialog."""
        return self._attachment_dialog

    @property
    def operation_progress(self) -> Gtk.ProgressBar:
        """Return the rewrite progress bar."""
        return self._operation_progress

    @property
    def operation_progress_used(self) -> bool:
        """Return whether the rewrite progress bar was revealed."""
        return self._operation_progress_used

    @property
    def operation_busy(self) -> bool:
        """Return whether a rewrite is running."""
        return self._operation_busy

    @property
    def last_operation_summary(self) -> OperationSummary | None:
        """Return the most recent rewrite summary."""
        return self._last_operation_summary

    @property
    def unmanaged_dialog(self) -> Adw.AlertDialog | None:
        """Return the unmanaged-link report dialog."""
        return self._unmanaged_dialog

    @property
    def undo_available(self) -> bool:
        """Return whether the visible toast can undo the last operation."""
        return self._last_undo is not None

    @property
    def undo_toast(self) -> Adw.Toast | None:
        """Return the current undo toast."""
        return self._undo_toast

    @property
    def save_details_dialog(self) -> Adw.AlertDialog | None:
        """Return the save-failure details dialog."""
        return self._save_details_dialog

    @property
    def last_save_error_kind(self) -> str:
        """Return the last classified save error."""
        return self._last_save_error_kind

    @property
    def newer_schema_banner(self) -> Adw.Banner:
        """Return the newer-schema banner."""
        return self._newer_schema_banner

    @property
    def schema_dialog(self) -> Adw.AlertDialog | None:
        """Return the newer-schema details dialog."""
        return self._schema_dialog

    @property
    def conflict_banner(self) -> Adw.Banner:
        """Return the external-change conflict banner."""
        return self._conflict_banner

    @property
    def conflict_dialog(self) -> Adw.AlertDialog | None:
        """Return the external-change review dialog."""
        return self._conflict_dialog

    @property
    def read_only_banner(self) -> Adw.Banner:
        """Return the read-only banner."""
        return self._read_only_banner

    @property
    def watcher(self) -> GioFileWatcher | None:
        """Return the current file watcher."""
        return self._watcher

    @property
    def operation_progress_delay(self) -> int:
        """Return the delay before the progress bar is revealed."""
        return self._operation_progress_delay

    @operation_progress_delay.setter
    def operation_progress_delay(self, value: int) -> None:
        """Set the delay before the progress bar is revealed."""
        self._operation_progress_delay = max(value, 0)

    @property
    def menu_button(self) -> Gtk.MenuButton:
        """Return the page menu button."""
        return self._menu_button

    @property
    def sidebar_header(self) -> Adw.HeaderBar:
        """Return the sidebar header bar."""
        return self._sidebar_header

    @property
    def primary_menu_button(self) -> Gtk.MenuButton:
        """Return the primary menu button."""
        return self._primary_menu_button

    @property
    def primary_menu(self) -> Gio.Menu:
        """Return the primary menu model."""
        return self._primary_menu

    @property
    def page_menu(self) -> Gio.Menu:
        """Return the page menu model."""
        return self._build_page_menu()

    @property
    def context_menu_model(self) -> Gio.MenuModel | None:
        """Return the most recently shown context menu model."""
        return self._context_menu_model

    @property
    def sidebar_context_menu(self) -> Gtk.PopoverMenu:
        """Return the sidebar context popover."""
        return self._sidebar_context

    @property
    def section_context_menu(self) -> Gtk.PopoverMenu:
        """Return the section overview context popover."""
        return self._section_context

    @property
    def current_node(self) -> SidebarNode | None:
        """Return the node currently shown."""
        return self._current_node

    @property
    def history_index(self) -> int:
        """Return the current history position."""
        return self._history_index

    @property
    def sidebar_list(self) -> Gtk.ListView:
        """Return the sidebar list view."""
        return self._sidebar_list

    @property
    def sidebar_stack(self) -> Gtk.Stack:
        """Return the sidebar empty/list stack."""
        return self._sidebar_stack

    @property
    def sidebar_model(self) -> Gtk.TreeListModel | None:
        """Return the sidebar tree model."""
        return self._tree_model

    @property
    def vault(self) -> pathlib.Path | None:
        """Return the loaded vault root, if any."""
        return self._vault

    def set_vault(self, vault: pathlib.Path) -> bool:
        """Load a real Wiki Folder or keep the welcome page."""
        if not vault.is_dir():
            return False
        if self._watcher is not None:
            self._watcher.stop()
            self._watcher = None
        self._vault = vault.resolve()
        try:
            tree = FileSystemPageRepository(self._vault).scan()
        except (OSError, RepositoryError):
            return False
        loaded_settings = VaultSettingsFile.for_vault(self._vault).load()
        self._vault_settings = loaded_settings.settings
        self._vault_settings_warnings = loaded_settings.warnings
        self._apply_effective_appearance()
        self._local_records = self._local_plugins.discover()
        self._local_loaded = {}
        self._apply_plugin_selection()
        self._build_sidebar_model(tree)
        self._link_graph = LinkGraph(tree)
        self._navigation = NavigationIndex(tree)
        self._pages = [entry.page for entry in tree.iter_pages()]
        self._categories = CategoryIndex(self._pages)
        self._ignored_paths = [item.path.as_posix() for item in tree.ignored]
        self._collision_paths = [" / ".join(slug.text for slug in collision.slugs) for collision in tree.collisions]
        self._invalid_entries = self._collect_invalid_entries(tree)
        self._update_invalid_banner()
        self._reset_vault_dialogs()
        self._search_index = None
        self._search_open = False
        self._search_previous_state = None
        self._refresh_search_categories()
        pages = list(tree.iter_pages())
        if pages:
            self._sidebar_stack.set_visible_child_name("list")
        else:
            self._sidebar_empty.set_title("Empty Wiki Folder")
            self._sidebar_empty.set_description("Create a page to get started.")
            self._sidebar_stack.set_visible_child_name("empty")
        self._content_title.set_title("No Page Selected")
        self._content_title.set_subtitle("")
        self._new_page_button.set_visible(False)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._content_stack.set_visible_child_name(_NO_SELECTION)
        self._sidebar_title.set_subtitle(self._vault.name)
        self._warn_about_vault_settings()
        self._watcher = GioFileWatcher(self._vault)
        self._watcher.start(self._on_file_events)
        return True

    def _reset_vault_dialogs(self) -> None:
        """Close and forget dialogs tied to the previous vault."""
        if self._special_pages_dialog is not None:
            self._special_pages_dialog.close()
        self._preferences_dialog = None
        self._vault_settings_dialog = None
        self._links_dialog = None
        self._page_info_dialog = None
        self._redirect_dialog = None
        self._categories_dialog = None
        self._special_pages_dialog = None

    def show_section_placeholder(self, title: str | None = None) -> None:
        """Show an empty section placeholder."""
        self._content_title.set_title(title or "Section")
        self._content_title.set_subtitle("")
        self._close_context_menus()
        self._section_list.remove_all()
        self._section_rows.clear()
        self._section_page.set_visible_child_name("empty")
        self._new_page_button.set_visible(False)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._read_only_banner.set_revealed(False)
        self._content_stack.set_visible_child_name(_SECTION)

    def show_section_overview(self, node: SidebarNode) -> None:
        """Show a section's child sections and pages."""
        self._content_title.set_title(node.name)
        self._content_title.set_subtitle(self._breadcrumb(node))
        self._close_context_menus()
        self._section_list.remove_all()
        self._section_rows.clear()
        for child in node.children:
            if not isinstance(child, SidebarNode):
                continue
            row = Adw.ActionRow(title=child.name)
            row.set_name(child.key)
            row.add_prefix(Gtk.Image.new_from_icon_name(child.icon_name))
            row.set_activatable(True)
            if child.children.get_n_items():
                row.add_suffix(Gtk.Image.new_from_icon_name("go-next-symbolic"))
            self._section_rows[child.key] = child
            self._section_list.append(row)
        if node.children.get_n_items():
            self._section_page.set_visible_child_name("list")
        else:
            self._section_page.set_visible_child_name("empty")
        self._new_page_button.set_visible(True)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._content_stack.set_visible_child_name(_SECTION)

    def show_page_placeholder(self, title: str | None = None) -> None:
        """Show the page content placeholder."""
        self._content_title.set_title(title or "Page")
        self._content_title.set_subtitle("")
        self._new_page_button.set_visible(False)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._content_stack.set_visible_child_name(_PAGE)

    def _breadcrumb(self, node: SidebarNode | None = None) -> str:
        """Return the section path shown in the content subtitle."""
        names: list[str] = []
        current = node
        while current is not None:
            names.append(current.name)
            current = current.parent
        return " / ".join(reversed(names))

    def _on_section_row_activated(
        self,
        _list_box: Gtk.ListBox,
        row: Gtk.ListBoxRow,
    ) -> None:
        """Open the section or page represented by a row."""
        node = self._section_rows.get(row.get_name())
        if node is None:
            return
        self._navigate(node)

    def _on_sidebar_context_click(
        self,
        _gesture: Gtk.GestureClick,
        _n_press: int,
        x: float,
        y: float,
    ) -> None:
        """Open the context menu for the sidebar row under the pointer."""
        node = self._node_at(self._sidebar_list, x, y)
        if node is not None:
            self.show_sidebar_context(node, x, y)

    def _on_sidebar_key(
        self,
        _controller: Gtk.EventControllerKey,
        keyval: int,
        _keycode: int,
        state: Gdk.ModifierType,
    ) -> bool:
        """Open the sidebar context menu from the keyboard."""
        if keyval == Gdk.KEY_Menu or (keyval == Gdk.KEY_F10 and state & Gdk.ModifierType.SHIFT_MASK):
            return self.show_context_for_selection() is not None
        return False

    @staticmethod
    def _node_at(
        widget: Gtk.Widget,
        x: float,
        y: float,
    ) -> SidebarNode | None:
        """Find the sidebar node under a widget-local point."""
        picked = widget.pick(x, y, Gtk.PickFlags.DEFAULT)
        while picked is not None:
            if isinstance(picked, Gtk.TreeExpander):
                row = picked.get_list_row()
                if row is not None:
                    node = row.get_item()
                    if isinstance(node, SidebarNode):
                        return node
            picked = picked.get_parent()
        return None

    def _selected_node(self) -> SidebarNode | None:
        """Return the selected sidebar node."""
        if self._tree_model is None:
            return None
        position = self._sidebar_selection.get_selected()
        if position == Gtk.INVALID_LIST_POSITION:
            return None
        row = self._tree_model.get_row(position)
        if row is None:
            return None
        node = row.get_item()
        return node if isinstance(node, SidebarNode) else None

    def show_context_for_selection(self) -> Gio.MenuModel | None:
        """Open the context menu for the selected sidebar row."""
        node = self._selected_node()
        if node is None:
            return None
        return self.show_sidebar_context(node)

    def show_sidebar_context(
        self,
        node: SidebarNode,
        x: float = 0,
        y: float = 0,
    ) -> Gio.MenuModel:
        """Show the page or section context menu for a sidebar node."""
        model = self._build_section_menu() if node.is_section else self._build_page_menu()
        self._context_menu_model = model
        self._sidebar_context.set_menu_model(model)
        self._attach_popover(self._sidebar_context, self._sidebar_list)
        self._point_popover(self._sidebar_context, x, y)
        self._sidebar_context.popup()
        return model

    def _on_section_context_click(
        self,
        _gesture: Gtk.GestureClick,
        _n_press: int,
        x: float,
        y: float,
    ) -> None:
        """Open the context menu for the section row under the pointer."""
        row = self._section_row_at(x, y)
        if row is None:
            return
        node = self._section_rows.get(row.get_name())
        if node is not None:
            self.show_section_context(node, x, y)

    def _on_section_key(
        self,
        _controller: Gtk.EventControllerKey,
        keyval: int,
        _keycode: int,
        state: Gdk.ModifierType,
    ) -> bool:
        """Open the section context menu from the keyboard."""
        if keyval != Gdk.KEY_Menu and not (keyval == Gdk.KEY_F10 and state & Gdk.ModifierType.SHIFT_MASK):
            return False
        row = self._section_list.get_selected_row()
        if row is None:
            row = self._section_list.get_row_at_index(0)
        if row is None:
            return False
        node = self._section_rows.get(row.get_name())
        if node is None:
            return False
        self.show_section_context(node)
        return True

    def _section_row_at(self, x: float, y: float) -> Adw.ActionRow | None:
        """Find the section action row under a widget-local point."""
        picked = self._section_list.pick(x, y, Gtk.PickFlags.DEFAULT)
        while picked is not None:
            if isinstance(picked, Adw.ActionRow):
                return picked
            picked = picked.get_parent()
        return None

    def show_section_context(
        self,
        node: SidebarNode,
        x: float = 0,
        y: float = 0,
    ) -> Gio.MenuModel:
        """Show the page or section context menu for an overview row."""
        model = self._build_section_menu() if node.is_section else self._build_page_menu()
        self._context_menu_model = model
        self._section_context.set_menu_model(model)
        self._attach_popover(self._section_context, self._section_list)
        self._point_popover(self._section_context, x, y)
        self._section_context.popup()
        return model

    @staticmethod
    def _attach_popover(popover: Gtk.PopoverMenu, parent: Gtk.Widget) -> None:
        """Attach a popover to its current parent only while showing."""
        if popover.get_visible():
            popover.popdown()
        if popover.get_parent() is not None:
            popover.unparent()
        popover.set_parent(parent)

    def _close_context_menus(self) -> None:
        """Close and detach context popovers."""
        for popover in (self._sidebar_context, self._section_context):
            if popover.get_visible():
                popover.popdown()
            if popover.get_parent() is not None:
                popover.unparent()

    @staticmethod
    def _point_popover(popover: Gtk.PopoverMenu, x: float, y: float) -> None:
        """Point a popover at a widget-local position."""
        rectangle = Gdk.Rectangle()
        rectangle.x = int(x)
        rectangle.y = int(y)
        rectangle.width = 1
        rectangle.height = 1
        popover.set_pointing_to(rectangle)

    def open_key(self, key: str) -> bool:
        """Open a sidebar node by key or alias and report whether it exists."""
        node = self._node_for_key(key)
        if node is None:
            return False
        self._navigate(node)
        return True

    def _node_for_key(self, key: str) -> SidebarNode | None:
        """Return the node for a key, following page aliases when needed."""
        node = self._nodes_by_key.get(key)
        if node is not None:
            return node
        if self._navigation is None:
            return None
        alias = self._navigation.alias_target(key)
        return None if alias is None else self._nodes_by_key.get(alias.text)

    def _navigate(self, node: SidebarNode, *, record: bool = True) -> None:
        """Flush pending edits, follow redirects, and record page history."""
        if not self._flush_autosave():
            return
        node, problem = self._redirect_target(node)
        if problem is not None:
            self._show_redirect_problem(problem)
            return
        if record:
            if self._history_index + 1 < len(self._history):
                del self._history[self._history_index + 1 :]
            if not self._history or self._history[-1] is not node:
                self._history.append(node)
            self._history_index = len(self._history) - 1
        self._render_node(node)
        self._update_history_buttons()

    def _redirect_target(self, node: SidebarNode) -> tuple[SidebarNode, Redirect | None]:
        """Return the page to show and a redirect problem when one exists."""
        if self._navigation is None or node.page is None:
            return node, None
        redirect = self._navigation.redirect_for(node.page.slug)
        if redirect is None:
            return node, None
        if redirect.problem is not None:
            return node, redirect
        target = self._nodes_by_key.get(redirect.target.text) if redirect.target is not None else None
        return (target if target is not None else node), None

    def _show_redirect_problem(self, redirect: Redirect) -> None:
        """Explain why a redirect cannot reach a page."""
        heading = "Redirect Loop" if redirect.problem is RedirectProblem.CYCLE else "Redirect Problem"
        message = self._navigation.message_for(redirect) if self._navigation is not None else "Redirect problem"
        dialog = Adw.AlertDialog(heading=heading, body=message)
        dialog.add_response("close", "Close")
        dialog.set_close_response("close")
        self._redirect_dialog = dialog
        dialog.present(self)

    def _render_node(self, node: SidebarNode) -> None:
        """Render a section or page node and reveal it in the sidebar."""
        self._current_node = node
        if node.is_section:
            self.show_section_overview(node)
        else:
            self._show_page_node(node)
        self._select_sidebar_node(node)

    def _select_sidebar_node(self, node: SidebarNode) -> None:
        """Select a node in the sidebar, expanding its ancestors."""
        if self._tree_model is None or not self._expand_ancestors(node):
            return
        position = self._row_position(node)
        if position == Gtk.INVALID_LIST_POSITION:
            return
        self._sidebar_selection.set_selected(position)
        self._sidebar_list.scroll_to(position, Gtk.ListScrollFlags.NONE, None)

    def _expand_ancestors(self, node: SidebarNode) -> bool:
        """Expand every ancestor so the node is visible, or return false."""
        ancestors: list[SidebarNode] = []
        parent = node.parent
        while parent is not None:
            ancestors.append(parent)
            parent = parent.parent
        for ancestor in reversed(ancestors):
            position = self._row_position(ancestor)
            if position == Gtk.INVALID_LIST_POSITION:
                return False
            row = self._tree_model.get_row(position) if self._tree_model else None
            if row is not None and not row.get_expanded() and ancestor.children.get_n_items():
                row.set_expanded(True)
        return True

    def _row_position(self, node: SidebarNode) -> int:
        """Return the flattened row position for a sidebar node."""
        if self._tree_model is None:
            return Gtk.INVALID_LIST_POSITION
        for position in range(self._tree_model.get_n_items()):
            row = self._tree_model.get_row(position)
            if row is not None and row.get_item() is node:
                return position
        return Gtk.INVALID_LIST_POSITION

    def _show_page_node(self, node: SidebarNode, *, edit: bool = False) -> None:
        """Show the rendered page with its breadcrumb and editor source."""
        self._content_title.set_title(node.name)
        subtitle = self._breadcrumb(node.parent)
        if not subtitle and self._vault is not None:
            subtitle = self._vault.name
        self._content_title.set_subtitle(subtitle)
        self._new_page_button.set_visible(False)
        self._content_stack.set_visible_child_name(_PAGE)
        self._edit_toggle.set_sensitive(True)
        self._edit_toggle.set_active(edit)
        self._page_stack.set_visible_child_name("edit" if edit else "preview")
        self._update_read_only_state(node)
        if node.page is not None:
            self._editor_view.set_text(node.page.to_document())
            dark, high_contrast = self.preview_appearance
            self._preview_view.show_page(
                node.page.body,
                self._base_uri(),
                PreviewOptions(
                    dark=dark,
                    high_contrast=high_contrast,
                    page_path=node.key,
                    toc=node.page.header.toc is True,
                ),
            )
            self._preview_view.show_categories(self._category_names(node.page.slug))
        if edit:
            self._editor_view.grab_editor_focus()

    def start_editing(self) -> None:
        """Open the current page in the editor."""
        if self._current_node is not None and self._current_node.page is not None:
            self._edit_toggle.set_active(True)

    def _on_edit_toggled(self, toggle: Gtk.ToggleButton) -> None:
        """Switch between the preview and the editor."""
        if not toggle.get_active():
            self._flush_autosave()
            self._clear_edit_session()
            self._discard_button.set_visible(False)
            self._page_stack.set_visible_child_name("preview")
            if self._current_node is not None and self._current_node.page is not None:
                self._render_current_preview()
            return
        if self._edit_baseline is None:
            self._edit_baseline = self._editor_view.get_text()
        self._discard_button.set_visible(True)
        self._page_stack.set_visible_child_name("edit")
        self._editor_view.grab_editor_focus()

    def _clear_edit_session(self) -> None:
        """Forget the baseline and creation markers of the current edit."""
        self._edit_baseline = None
        self._edit_created_slug = None
        self._edit_origin_key = None

    def _on_discard_clicked(self, _button: Gtk.Button) -> None:
        """Discard the current edit session from the header button."""
        self.discard_edits()

    def discard_edits(self) -> bool:
        """Discard the current edit session and report whether it succeeded."""
        node = self._current_node
        if node is None or node.page is None or self._vault is None:
            return False
        if self._edit_baseline is None:
            return False
        if self._conflict_path is not None:
            self._conflict_banner.set_revealed(True)
            self._show_toast("Review the external change before discarding")
            return False
        self._autosave.cancel()
        if self._edit_created_slug is not None and node.key == self._edit_created_slug.text:
            return self._discard_created_page()
        return self._restore_edit_baseline(node)

    def _restore_edit_baseline(self, node: SidebarNode) -> bool:
        """Write the baseline document back over the current edits."""
        if self._vault is None or self._edit_baseline is None:
            return False
        if self._watcher is not None:
            self._watcher.suppress(VaultPath(f"{node.key}.md"))
        try:
            page = Page.from_document(f"{node.key}.md", self._edit_baseline)
            FileSystemPageRepository(self._vault).write_page(page)
        except (OSError, ValueError) as error:
            self._show_save_error(str(error))
            return False
        node.page = page
        self._remember_page(page)
        if self._link_graph is not None:
            self._link_graph.update_page(page)
        if self._navigation is not None:
            self._navigation.update_page(page)
        if self._categories is not None:
            self._categories.update_page(page)
            self._refresh_search_categories()
        self._search_index = None
        if self._special_pages_dialog is not None:
            self._special_pages_dialog.mark_stale()
        self._editor_view.set_text(page.to_document())
        self._clear_edit_session()
        self._edit_toggle.set_active(False)
        self._banner.set_revealed(False)
        self._show_toast("Changes Discarded")
        return True

    def _discard_created_page(self) -> bool:
        """Delete a page created during the current edit session."""
        if self._vault is None or self._edit_created_slug is None:
            return False
        slug = self._edit_created_slug
        origin_key = self._edit_origin_key
        try:
            FileSystemPageRepository(self._vault).delete_page(slug)
        except (OSError, ValueError) as error:
            self._show_toast(str(error))
            return False
        self._autosave.cancel()
        self._current_node = None
        self._clear_edit_session()
        if not self.set_vault(self._vault):
            self._show_toast("Could not refresh the Wiki Folder")
            return False
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        target = self._nodes_by_key.get(origin_key) if origin_key else None
        if target is None:
            parent = slug.parent
            target = self._nodes_by_key.get(parent.text) if parent is not None else None
        if target is not None:
            self._navigate(target)
        else:
            self._content_title.set_title("No Page Selected")
            self._content_title.set_subtitle("")
            self._content_stack.set_visible_child_name(_NO_SELECTION)
        self._show_toast("Page Discarded")
        return True

    def _on_editor_changed(self, text: str) -> None:
        """Schedule an autosave for the changed document."""
        self._banner.set_revealed(False)
        self._autosave.schedule(text)

    def _save_document(self, text: str) -> None:
        """Validate and atomically write the current page document."""
        node = self._current_node
        if node is None or node.page is None or self._vault is None:
            return
        if not node.page.is_supported:
            return
        if self._watcher is not None:
            self._watcher.suppress(VaultPath(f"{node.key}.md"))
        page = Page.from_document(f"{node.key}.md", text)
        FileSystemPageRepository(self._vault).write_page(page)
        node.page = page

    def _on_autosave_error(self, error: Exception) -> None:
        """Surface a failed autosave and decide whether to retry."""
        message = "Page header is missing or invalid" if isinstance(error, ValueError) else "Could Not Save Page"
        kind = self._classify_save_error(error)
        GLib.idle_add(self._show_save_error, message, error, kind)

    @staticmethod
    def _classify_save_error(error: Exception) -> str:
        """Classify a save failure for feedback and retry policy."""
        if isinstance(error, ValueError):
            return "invalid"
        if isinstance(error, PermissionError):
            return "permission"
        if isinstance(error, OSError):
            if error.errno in {errno.EACCES, errno.EROFS}:
                return "permission"
            if error.errno == errno.ENOSPC:
                return "disk-full"
        return "transient"

    def _show_save_error(
        self,
        message: str,
        error: Exception | None = None,
        kind: str = "",
    ) -> bool:
        """Show the save-failure banner and store the details."""
        self._last_save_error = error
        self._last_save_error_kind = kind
        self._banner.set_title(message)
        self._banner.set_revealed(True)
        if kind == "transient" and self._save_retry_count < _MAX_SAVE_RETRIES:
            self._schedule_save_retry()
        return False

    def _schedule_save_retry(self) -> None:
        """Retry a transient save failure after a short delay."""
        if self._save_retry_id:
            return
        self._save_retry_id = GLib.timeout_add(2000, self._retry_save_timeout)

    def _retry_save_timeout(self) -> bool:
        """Retry a transient save failure."""
        self._save_retry_id = 0
        self._save_retry_count += 1
        if self._flush_autosave():
            self._banner.set_revealed(False)
            return False
        if self._save_retry_count < _MAX_SAVE_RETRIES:
            self._schedule_save_retry()
        return False

    def _on_save_banner_clicked(self, _banner: Adw.Banner) -> None:
        """Retry the pending save from the banner."""
        self.retry_save()

    def retry_save(self) -> bool:
        """Retry the pending save and hide the banner on success."""
        if self._flush_autosave():
            self._save_retry_count = 0
            self._banner.set_revealed(False)
            self._show_toast("Page Saved")
            return True
        return False

    def show_save_details(self) -> None:
        """Show the persisted save error and recovery guidance."""
        kind = self._last_save_error_kind or "unknown"
        detail = str(self._last_save_error) if self._last_save_error is not None else ""
        dialog = Adw.AlertDialog(
            heading="Could Not Save Page",
            body=(f"Error type: {kind}\n{detail}\n\nThe editor buffer is retained. Fix the problem and choose Retry."),
        )
        dialog.add_response("close", "Close")
        dialog.set_close_response("close")
        self._save_details_dialog = dialog
        dialog.present(self)

    def _hide_save_banner(self) -> bool:
        """Hide the banner after a later successful save."""
        self._banner.set_revealed(False)
        self._save_retry_count = 0
        return False

    def _on_autosave_saved(self, _text: str) -> None:
        """Refresh the preview after a successful autosave."""
        GLib.idle_add(self._after_autosave_saved)

    def _after_autosave_saved(self) -> bool:
        """Re-render the preview from the saved page."""
        self._banner.set_revealed(False)
        self._save_retry_count = 0
        if self._current_node is not None and self._current_node.page is not None:
            if self._link_graph is not None:
                self._link_graph.update_page(self._current_node.page)
            if self._navigation is not None:
                self._navigation.update_page(self._current_node.page)
            if self._categories is not None:
                self._categories.update_page(self._current_node.page)
                self._refresh_search_categories()
            self._remember_page(self._current_node.page)
            if self._special_pages_dialog is not None:
                self._special_pages_dialog.mark_stale()
            if self._page_stack.get_visible_child_name() == "preview":
                self._render_current_preview()
        return False

    def _render_current_preview(self) -> None:
        """Render the current page body in the preview."""
        node = self._current_node
        if node is None or node.page is None:
            return
        dark, high_contrast = self.preview_appearance
        self._preview_view.show_page(
            node.page.body,
            self._base_uri(),
            PreviewOptions(
                dark=dark,
                high_contrast=high_contrast,
                page_path=node.key,
                toc=node.page.header.toc is True,
            ),
        )
        self._preview_view.show_categories(self._category_names(node.page.slug))

    def _category_names(self, slug: Slug) -> tuple[str, ...]:
        """Return the display names of a page's categories."""
        if self._categories is None:
            return ()
        return tuple(category.name for category in self._categories.for_page(slug))

    def _remember_page(self, page: Page) -> None:
        """Keep the page list current for snapshots and the search rebuild."""
        for index, existing in enumerate(self._pages):
            if existing.slug.text == page.slug.text:
                self._pages[index] = page
                return
        self._pages.append(page)

    def _flush_autosave(self) -> bool:
        """Write any pending edit, returning whether it succeeded."""
        autosave = getattr(self, "_autosave", None)
        return True if autosave is None else autosave.flush()

    @property
    def preview_appearance(self) -> tuple[bool, bool]:
        """Return whether the preview follows dark and high-contrast mode."""
        dark = bool(self._style_manager.get_dark())
        high_contrast = bool(self._style_manager.get_high_contrast())
        gtk_settings = Gtk.Settings.get_default()
        if gtk_settings is not None:
            theme = str(gtk_settings.get_property("gtk-theme-name") or "")
            high_contrast = (
                high_contrast
                or "highcontrast"
                in theme.replace(
                    " ",
                    "",
                ).lower()
            )
        return dark, high_contrast

    @property
    def vault_settings(self) -> VaultSettings | None:
        """Return the loaded per-vault settings, if a vault is open."""
        return self._vault_settings

    @property
    def vault_settings_warnings(self) -> tuple[VaultSettingsWarning, ...]:
        """Return warnings produced while loading the vault settings."""
        return self._vault_settings_warnings

    @property
    def effective_appearance(self) -> Appearance:
        """Return the vault override or the app-wide appearance default."""
        if self._vault_settings is not None and self._vault_settings.appearance is not None:
            return self._vault_settings.appearance
        return self._settings.appearance

    def _apply_effective_appearance(self) -> None:
        """Apply the appearance that wins for the current vault."""
        Adw.StyleManager.get_default().set_color_scheme(
            _APPEARANCE_SCHEMES[self.effective_appearance],
        )

    def _warn_about_vault_settings(self) -> None:
        """Show the first settings warning after a vault opens."""
        if not self._vault_settings_warnings:
            return
        first = self._vault_settings_warnings[0]
        remaining = len(self._vault_settings_warnings) - 1
        suffix = f" (+{remaining} more)" if remaining else ""
        self._show_toast(f"Wiki Folder settings: {first.message}{suffix}")

    def _apply_plugin_selection(self) -> None:
        """Build the host for the current vault's built-in and local selection."""
        disabled = self._vault_settings.disabled_plugins if self._vault_settings is not None else frozenset()
        enabled = self._vault_settings.enabled_plugins if self._vault_settings is not None else frozenset()
        plugins = [plugin for plugin in BuiltInPlugins.plugins() if plugin.manifest.plugin_id not in disabled]
        for record in self._local_records:
            if record.plugin_id not in enabled or record.plugin_id in disabled or not record.valid:
                continue
            loaded = self._local_loaded.get(record.plugin_id)
            if loaded is None:
                loaded = self._local_plugins.load(record)
                self._local_loaded[record.plugin_id] = loaded
            if loaded.available and loaded.plugin is not None:
                plugins.append(loaded.plugin)
        host = PluginHost(plugins)
        for record in self._local_records:
            loaded = self._local_loaded.get(record.plugin_id)
            source = loaded if loaded is not None else record
            for diagnostic in source.diagnostics:
                host.add_diagnostic(
                    diagnostic.plugin_id,
                    diagnostic.message,
                    diagnostic.level,
                )
        self._preview_view.set_plugin_host(host)

    def _plugin_is_disabled(self, plugin_id: str) -> bool:
        """Return whether the current vault disables a plugin."""
        return self._vault_settings is not None and plugin_id in self._vault_settings.disabled_plugins

    def _plugin_subtitle(self, manifest: PluginManifest) -> str:
        """Return the version, API, state, and capabilities for a row."""
        state = "Off" if self._plugin_is_disabled(manifest.plugin_id) else "On"
        capabilities = ", ".join(sorted(manifest.capabilities)) or "None"
        return f"Version {manifest.version} · API {manifest.api_version} · {state} · Capabilities: {capabilities}"

    def _plugin_diagnostics_summary(self) -> str:
        """Return a short count for the diagnostics row."""
        diagnostics = self._preview_view.plugin_host.diagnostics
        if not diagnostics:
            return "No plugin errors were reported."
        return f"{len(diagnostics)} plugin error(s)."

    def _update_plugin_diagnostics_row(self) -> None:
        """Refresh the diagnostics row after a plugin change."""
        if self._plugin_diagnostics_row is not None:
            self._plugin_diagnostics_row.set_subtitle(self._plugin_diagnostics_summary())

    def _base_uri(self) -> str:
        """Return the file URI used to resolve a page's relative links."""
        if self._vault is None:
            return "file:///"
        return self._vault.as_uri() + "/"

    def refresh_preview_appearance(self) -> None:
        """Re-render the current page for the current theme."""
        self._on_preview_appearance_changed()

    def _on_preview_appearance_changed(self, *_args: object) -> None:
        """Re-render the current page when the colour scheme changes."""
        if self._current_node is not None and self._current_node.page is not None:
            self._show_page_node(self._current_node)

    def _on_preview_internal(self, uri: str) -> None:
        """Navigate to an internal preview link or create a missing page."""
        if self._vault is None:
            return
        parts = urllib.parse.urlsplit(uri)
        path = pathlib.Path(urllib.parse.unquote(parts.path))
        key = self._link_key(path)
        node = self._node_for_key(key)
        if node is not None:
            self._navigate(node)
            return
        if path.is_file():
            try:
                Gio.AppInfo.launch_default_for_uri(path.as_uri(), None)
            except GLib.Error:
                self._show_toast("Could not open attachment")
            return
        if self._is_page_target(parts.path) and path.is_relative_to(self._vault):
            self._create_page_for_target(key, origin=self._current_node)
            return
        self._show_toast("Page not found")

    @staticmethod
    def _is_page_target(raw_path: str) -> bool:
        """Return whether a raw URI path names a missing Markdown page."""
        if not raw_path or raw_path.endswith("/"):
            return False
        suffix = pathlib.PurePosixPath(raw_path).suffix.casefold()
        return suffix in {"", ".md"}

    @staticmethod
    def _slug_for_target(target: str) -> Slug | None:
        """Return a page slug for a target, or none for a non-page path."""
        text = target[:-3] if target.casefold().endswith(".md") else target
        if not text or pathlib.PurePosixPath(text).suffix:
            return None
        return Slug(text)

    def _create_page_for_target(
        self,
        target: str,
        *,
        origin: SidebarNode | None = None,
    ) -> bool:
        """Create and open a page at a resolved missing target path."""
        if self._vault is None:
            return False
        try:
            slug = self._slug_for_target(target)
        except ValueError as error:
            self._show_toast(f"Could not create page: {error}")
            return False
        if slug is None:
            self._show_toast("Page not found")
            return False
        try:
            page = CreatePage(
                FileSystemPageRepository(self._vault),
            ).execute(slug.parent, slug.leaf)
        except (OSError, ValueError) as error:
            self._show_toast(f"Could not create page: {error}")
            return False
        origin_key = origin.key if origin is not None else None
        if not self.set_vault(self._vault):
            self._show_toast("Could not refresh the Wiki Folder")
            return False
        node = self._nodes_by_key.get(page.slug.text)
        if node is not None:
            self._navigate(node)
            self._edit_created_slug = page.slug
            self._edit_origin_key = origin_key
            self.start_editing()
        self._show_toast("Page Created")
        return True

    def _link_key(self, path: pathlib.Path) -> str:
        """Convert a preview file path to a sidebar node key."""
        relative: pathlib.Path | None = None
        if self._vault is not None:
            try:
                relative = path.relative_to(self._vault)
            except ValueError:
                if path.is_absolute():
                    relative = pathlib.Path(*path.parts[1:])
        text = relative.as_posix() if relative is not None else path.as_posix()
        return text.removesuffix(".md").rstrip("/")

    def _on_preview_external(self, uri: str) -> None:
        """Open an external preview link with the user's default application."""
        try:
            Gio.AppInfo.launch_default_for_uri(uri, None)
        except GLib.Error:
            self._show_toast("Could not open link")

    def _show_toast(self, message: str) -> None:
        """Show a transient message over the content."""
        self._last_toast = message
        self._toast_overlay.add_toast(Adw.Toast(title=message))

    def _go_back(self) -> None:
        """Move one entry back in history."""
        if self._history_index <= 0:
            return
        self._history_index -= 1
        self._render_node(self._history[self._history_index])
        self._update_history_buttons()

    def _go_forward(self) -> None:
        """Move one entry forward in history."""
        if self._history_index + 1 >= len(self._history):
            return
        self._history_index += 1
        self._render_node(self._history[self._history_index])
        self._update_history_buttons()

    def _go_parent(self) -> None:
        """Open the current node's parent."""
        if self._current_node is not None and self._current_node.parent is not None:
            self._navigate(self._current_node.parent)

    def _update_history_buttons(self) -> None:
        """Enable back and forward only when history allows."""
        self._back_button.set_sensitive(self._history_index > 0)
        self._forward_button.set_sensitive(
            self._history_index + 1 < len(self._history),
        )

    def _build_sidebar_model(self, tree: VaultTree) -> None:
        """Build the tree model from a scanned vault."""
        self._sidebar_root = Gio.ListStore.new(SidebarNode)
        self._nodes_by_key = {}
        for section in tree.root.sections:
            self._sidebar_root.append(self._section_node(section))
        for page in tree.root.pages:
            self._sidebar_root.append(self._page_node(page))
        self._tree_model = Gtk.TreeListModel.new(
            self._sidebar_root,
            False,
            False,
            self._child_model,
        )
        self._sidebar_selection.set_model(self._tree_model)
        for position in range(self._tree_model.get_n_items()):
            row = self._tree_model.get_row(position)
            if row is not None:
                self._watch_row(row)
        self._restore_expansion()

    def _section_node(
        self,
        section: VaultSection,
        parent: SidebarNode | None = None,
    ) -> SidebarNode:
        """Build a section row and its children."""
        node = SidebarNode(
            section.name,
            section.path.as_posix(),
            is_section=True,
            parent=parent,
        )
        self._nodes_by_key[node.key] = node
        for child in section.sections:
            node.children.append(self._section_node(child, node))
        for page in section.pages:
            node.children.append(self._page_node(page, node))
        return node

    def _page_node(
        self,
        page: VaultPageEntry,
        parent: SidebarNode | None = None,
    ) -> SidebarNode:
        """Build a page row and its namespace children."""
        node = SidebarNode(
            page.name,
            page.page.slug.text,
            is_section=False,
            parent=parent,
            page=page.page,
        )
        self._nodes_by_key[node.key] = node
        for section in page.sections:
            node.children.append(self._section_node(section, node))
        for child in page.pages:
            node.children.append(self._page_node(child, node))
        return node

    @staticmethod
    def _child_model(item: object) -> Gio.ListStore | None:
        """Return a node's child model, or none when it is a leaf."""
        if not isinstance(item, SidebarNode):
            return None
        return item.children if item.children.get_n_items() else None

    @staticmethod
    def _setup_sidebar_item(
        _factory: Gtk.SignalListItemFactory,
        list_item: Gtk.ListItem,
    ) -> None:
        """Create the expander, icon, and label for one row."""
        expander = Gtk.TreeExpander()
        box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        icon = Gtk.Image()
        label = Gtk.Label(xalign=0)
        box.append(icon)
        box.append(label)
        expander.set_child(box)
        list_item.set_child(expander)

    def _bind_sidebar_item(
        self,
        _factory: Gtk.SignalListItemFactory,
        list_item: Gtk.ListItem,
    ) -> None:
        """Bind a tree row to its node."""
        row = list_item.get_item()
        if not isinstance(row, Gtk.TreeListRow):
            return
        node = row.get_item()
        if not isinstance(node, SidebarNode):
            return
        expander = list_item.get_child()
        if not isinstance(expander, Gtk.TreeExpander):
            return
        expander.set_list_row(row)
        box = expander.get_child()
        if not isinstance(box, Gtk.Box):
            return
        icon = box.get_first_child()
        label = icon.get_next_sibling() if icon is not None else None
        if isinstance(icon, Gtk.Image):
            icon.set_from_icon_name(node.icon_name)
        if isinstance(label, Gtk.Label):
            label.set_label(node.name)
        self._watch_row(row)

    def _on_selection_changed(
        self,
        selection: Gtk.SingleSelection,
        _position: int,
        _n_items: int,
    ) -> None:
        """Show the placeholder for the selected row."""
        if self._tree_model is None:
            return
        position = selection.get_selected()
        if position == Gtk.INVALID_LIST_POSITION:
            return
        row = self._tree_model.get_row(position)
        if row is None:
            return
        node = row.get_item()
        if not isinstance(node, SidebarNode):
            return
        if node is self._current_node:
            return
        self._navigate(node)

    def _watch_row(self, row: Gtk.TreeListRow) -> None:
        """Connect the expansion handler once per row."""
        if id(row) in self._watched_rows:
            return
        self._watched_rows.add(id(row))
        row.connect("notify::expanded", self._on_row_expanded)

    def _watch_all_rows(self) -> None:
        """Watch every row currently flattened in the model."""
        if self._tree_model is None:
            return
        for position in range(self._tree_model.get_n_items()):
            row = self._tree_model.get_row(position)
            if row is not None:
                self._watch_row(row)

    def _on_row_expanded(
        self,
        _row: Gtk.TreeListRow,
        _parameter: object,
    ) -> None:
        """Persist the current expansion state."""
        self._watch_all_rows()
        if self._tree_model is None:
            return
        expanded: list[str] = []
        for position in range(self._tree_model.get_n_items()):
            current = self._tree_model.get_row(position)
            if current is None:
                continue
            node = current.get_item()
            if isinstance(node, SidebarNode) and node.is_section and current.get_expanded():
                expanded.append(node.key)
        self._settings.expanded_sections = expanded

    def _restore_expansion(self) -> None:
        """Expand persisted sections after loading a vault."""
        if self._tree_model is None:
            return
        saved = set(self._settings.expanded_sections)
        if not saved:
            return
        position = 0
        while position < self._tree_model.get_n_items():
            row = self._tree_model.get_row(position)
            if row is not None:
                node = row.get_item()
                if isinstance(node, SidebarNode) and node.key in saved:
                    self._watch_row(row)
                    row.set_expanded(True)
            position += 1
        self._watch_all_rows()

    def _update_read_only_state(self, node: SidebarNode) -> None:
        """Show read-only banners and gate editing for this page."""
        if self._vault is None or node.page is None:
            self._read_only_banner.set_revealed(False)
            self._newer_schema_banner.set_revealed(False)
            return
        if not node.page.is_supported:
            self._newer_schema_banner.set_revealed(True)
            self._read_only_banner.set_revealed(False)
            self._edit_toggle.set_active(False)
            self._edit_toggle.set_sensitive(False)
            self._menu_button.set_sensitive(False)
            return
        self._newer_schema_banner.set_revealed(False)
        self._menu_button.set_sensitive(True)
        writable = os.access(self._vault, os.W_OK) and os.access(
            self._vault / f"{node.key}.md",
            os.W_OK,
        )
        self._read_only_banner.set_revealed(not writable)
        if not writable:
            self._edit_toggle.set_sensitive(False)

    def show_schema_details(self) -> None:
        """Explain why a newer schema is read-only."""
        node = self._current_node
        if node is None or node.page is None:
            return
        version = node.page.header.schema_version
        dialog = Adw.AlertDialog(
            heading="Newer Page Format",
            body=(
                f"This page uses schema version {version}. Cartapacio supports "
                f"version {SUPPORTED_SCHEMA_VERSION}. The page is open read-only "
                "and will not be modified."
            ),
        )
        dialog.add_response("close", "Close")
        dialog.set_close_response("close")
        self._schema_dialog = dialog
        dialog.present(self)

    def _is_newer_schema(self, node: SidebarNode | None) -> bool:
        """Return whether a node uses an unsupported page schema."""
        return node is not None and node.page is not None and not node.page.is_supported

    def _on_file_events(self, events: tuple[FileEvent, ...]) -> None:
        """React to external filesystem changes."""
        if self._vault is None:
            return
        current = self._current_node
        current_path = f"{current.key}.md" if current is not None and current.page is not None else None
        if current_path is not None and any(event.path.as_posix() == current_path for event in events):
            self._handle_current_page_change()
            return
        invalid_paths = {path for path, _reason in self._invalid_entries}
        if any(
            event.kind in {FileEventKind.CREATED, FileEventKind.DELETED, FileEventKind.MOVED}
            or event.path.as_posix() in invalid_paths
            for event in events
        ):
            self._refresh_tree_preserving()

    def _handle_current_page_change(self) -> None:
        """Reload a clean page or ask about a dirty one."""
        current = self._current_node
        if current is None or current.page is None or self._vault is None:
            return
        if self._autosave.pending is not None:
            self._show_conflict()
            return
        self._reload_current_page()

    def _reload_current_page(self) -> None:
        """Replace the current buffer with the version on disk."""
        current = self._current_node
        if current is None or current.page is None or self._vault is None:
            return
        try:
            page = FileSystemPageRepository(self._vault).read_page(
                Slug(current.key),
            )
        except (OSError, ValueError):
            self._handle_invalid_current_page()
            return
        current.page = page
        self._remember_page(page)
        if self._link_graph is not None:
            self._link_graph.update_page(page)
        if self._navigation is not None:
            self._navigation.update_page(page)
        if self._categories is not None:
            self._categories.update_page(page)
            self._refresh_search_categories()
        if self._special_pages_dialog is not None:
            self._special_pages_dialog.mark_stale()
        self._editor_view.set_text(page.to_document())
        if self._edit_toggle.get_active():
            self._edit_baseline = page.to_document()
        self._show_page_node(current, edit=self._edit_toggle.get_active())
        self._conflict_banner.set_revealed(False)
        self._conflict_path = None

    def _show_conflict(self) -> None:
        """Keep the local buffer and warn that the file changed."""
        current = self._current_node
        if current is None:
            return
        self._autosave.cancel()
        self._conflict_path = current.key
        self._conflict_banner.set_title("Page Changed on Disk")
        self._conflict_banner.set_revealed(True)

    def _on_conflict_review(self, _banner: Adw.Banner) -> None:
        """Open the conflict review dialog from the banner."""
        self.review_conflict()

    def review_conflict(self) -> None:
        """Offer Reload, Keep Mine, and Cancel for a conflict."""
        if self._current_node is None:
            return
        dialog = Adw.AlertDialog(
            heading="Page Changed on Disk",
            body=(
                "The file changed externally while you had unsaved edits. "
                "Reload the file, keep your version, or cancel."
            ),
        )
        dialog.add_response("cancel", "Cancel")
        dialog.add_response("keep", "Keep Mine")
        dialog.add_response("reload", "Reload")
        dialog.set_close_response("cancel")
        dialog.set_default_response("cancel")
        dialog.connect("response", self._on_conflict_response)
        self._conflict_dialog = dialog
        dialog.present(self)

    def _on_conflict_response(
        self,
        _dialog: Adw.AlertDialog,
        response: str,
    ) -> None:
        """Apply the chosen conflict resolution."""
        if response == "reload":
            self._reload_current_page()
        elif response == "keep":
            self._keep_current_page()
        else:
            return
        self._conflict_banner.set_revealed(False)
        self._conflict_path = None

    def _keep_current_page(self) -> None:
        """Write the local buffer over the external version explicitly."""
        current = self._current_node
        if current is None or current.page is None or self._vault is None:
            return
        if not current.page.is_supported:
            return
        if self._watcher is not None:
            self._watcher.suppress(VaultPath(f"{current.key}.md"))
        try:
            page = Page.from_document(
                f"{current.key}.md",
                self._editor_view.get_text(),
            )
            FileSystemPageRepository(self._vault).write_page(page)
        except (OSError, ValueError) as error:
            self._show_save_error(str(error))
            return
        current.page = page
        self._show_page_node(current, edit=True)
        self._show_toast("Kept local changes")

    def _handle_invalid_current_page(self) -> None:
        """Remove an externally invalid page and explain why."""
        self._conflict_banner.set_title("Page Is No Longer Valid")
        self._refresh_tree_preserving()
        self._current_node = None
        self._content_title.set_title("Page Removed")
        self._content_title.set_subtitle(
            "The file was changed externally and is no longer a valid page.",
        )
        self._content_stack.set_visible_child_name(_NO_SELECTION)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._conflict_banner.set_revealed(True)

    def _refresh_tree_preserving(self) -> None:
        """Rescan the vault and keep the current page when it still exists."""
        current = self._current_node
        key = current.key if current is not None else None
        vault = self._vault
        if vault is None or not self.set_vault(vault):
            return
        node = self._nodes_by_key.get(key) if key is not None else None
        if node is not None:
            self._navigate(node)

    def _restart_watcher(self) -> None:
        """Rebuild the watcher for the current vault."""
        if self._vault is None:
            return
        if self._watcher is not None:
            self._watcher.stop()
        self._watcher = GioFileWatcher(self._vault)
        self._watcher.start(self._on_file_events)

    def _show_welcome(self) -> None:
        """Show the no-vault welcome state."""
        self._content_title.set_title("Cartapacio")
        self._content_title.set_subtitle("")
        self._new_page_button.set_visible(False)
        self._edit_toggle.set_active(False)
        self._edit_toggle.set_sensitive(False)
        self._content_stack.set_visible_child_name(_WELCOME)

    def _build_welcome_page(self) -> Adw.StatusPage:
        """Build the welcome page with its Open Folder action."""
        page = Adw.StatusPage(
            icon_name="folder-open-symbolic",
            title="Cartapacio",
            description="Open a Wiki Folder to begin",
        )
        button = Gtk.Button(label="Open Folder")
        button.add_css_class("suggested-action")
        button.set_action_name("win.open-folder")
        button.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Open Folder"],
        )
        page.set_child(button)
        return page

    @staticmethod
    def _build_placeholder(
        *,
        icon_name: str,
        title: str,
        description: str,
    ) -> Adw.StatusPage:
        """Build a centered empty-state page."""
        return Adw.StatusPage(
            icon_name=icon_name,
            title=title,
            description=description,
        )

    def _install_actions(self) -> None:
        """Register window actions."""
        self._install_core_actions()
        self._install_document_actions()
        self._install_placeholder_actions()
        self._install_accels()

    def _install_core_actions(self) -> None:
        """Register navigation and window actions."""
        close_action = Gio.SimpleAction.new("close", None)
        close_action.connect("activate", self._on_close)
        self.add_action(close_action)
        toggle_action = Gio.SimpleAction.new("toggle-sidebar", None)
        toggle_action.connect("activate", self._on_toggle_sidebar)
        self.add_action(toggle_action)
        open_action = Gio.SimpleAction.new("open-folder", None)
        open_action.connect("activate", self._on_open_folder)
        self.add_action(open_action)
        new_page_action = Gio.SimpleAction.new("new-page", None)
        new_page_action.connect("activate", self._on_new_page)
        self.add_action(new_page_action)
        back_action = Gio.SimpleAction.new("go-back", None)
        back_action.connect("activate", self._on_go_back)
        self.add_action(back_action)
        forward_action = Gio.SimpleAction.new("go-forward", None)
        forward_action.connect("activate", self._on_go_forward)
        self.add_action(forward_action)
        parent_action = Gio.SimpleAction.new("go-parent", None)
        parent_action.connect("activate", self._on_go_parent)
        self.add_action(parent_action)
        search_action = Gio.SimpleAction.new("search", None)
        search_action.connect("activate", self._on_search)
        self.add_action(search_action)

    def _install_document_actions(self) -> None:
        """Register preferences and document actions."""
        self._add_action("preferences", self._on_preferences)
        self._add_action("wiki-settings", self._on_vault_settings)
        self._add_action("shortcuts", self._on_shortcuts)
        self._add_action("about", self._on_about)
        self._add_action("new-child-page", self._on_new_child_page)
        self._add_action("rename-page", self._on_rename_page)
        self._add_action("move-page", self._on_move_page)
        self._add_action("rename-section", self._on_rename_section)
        self._add_action("move-section", self._on_move_section)
        self._add_action("delete-page", self._on_delete_page)
        self._add_action("delete-section", self._on_delete_section)
        self._add_action("add-attachment", self._on_add_attachment)
        self._add_action("what-links-here", self._on_what_links_here)
        self._add_action("page-info", self._on_page_info)
        self._add_action("categories", self._on_categories)
        self._add_action("special-pages", self._on_special_pages)
        self._add_action("random-page", self._on_random_page)

    def _add_action(
        self,
        name: str,
        handler: Callable[[Gio.SimpleAction, object], None],
    ) -> None:
        """Create and register one window action."""
        action = Gio.SimpleAction.new(name, None)
        action.connect("activate", handler)
        self.add_action(action)

    def _install_placeholder_actions(self) -> None:
        """Register actions reserved for later changes."""
        for name in (
            "help",
            "copy-link",
        ):
            placeholder = Gio.SimpleAction.new(name, None)
            placeholder.connect("activate", self._on_placeholder)
            self.add_action(placeholder)

    def _install_accels(self) -> None:
        """Register the application accelerators."""
        application = self.get_application()
        if application is None:
            return
        application.set_accels_for_action("win.toggle-sidebar", ["F9"])
        application.set_accels_for_action("win.go-back", ["<Alt>Left"])
        application.set_accels_for_action("win.go-forward", ["<Alt>Right"])
        application.set_accels_for_action("win.go-parent", ["<Alt>Up"])
        application.set_accels_for_action("win.search", ["<Control>f"])
        application.set_accels_for_action("win.preferences", ["<Control>comma"])
        application.set_accels_for_action("win.shortcuts", ["<Control>question"])
        application.set_accels_for_action("win.new-page", ["<Control>n"])
        application.set_accels_for_action("win.new-child-page", ["<Control><Shift>n"])
        application.set_accels_for_action("win.rename-page", ["F2"])
        application.set_accels_for_action("win.move-page", ["<Control><Shift>m"])
        application.set_accels_for_action("win.add-attachment", ["<Control><Shift>a"])
        application.set_accels_for_action("win.special-pages", ["<Control><Shift>p"])
        application.set_accels_for_action("win.random-page", ["<Control><Shift>r"])

    def _on_close(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Close the window."""
        del action, parameter
        self.close()

    def _on_toggle_sidebar(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Toggle between the sidebar and content panes."""
        del action, parameter
        self._split_view.set_show_content(not self._split_view.get_show_content())

    def _on_open_folder(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Ask for a Wiki Folder and load it."""
        del action, parameter
        dialog = Gtk.FileDialog(title="Open Wiki Folder")
        dialog.select_folder(self, None, self._on_folder_selected)

    def _on_new_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the New Page dialog for the current section."""
        del action, parameter
        self._open_new_page_dialog(self._default_new_page_parent())

    def _on_new_child_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the New Page dialog inside the current page namespace."""
        del action, parameter
        node = self._current_node
        if self._is_newer_schema(node):
            return
        parent = Slug(node.key) if node is not None else None
        self._open_new_page_dialog(parent)

    def _default_new_page_parent(self) -> Slug | None:
        """Return the section to preselect for a new page."""
        node = self._current_node
        if node is None:
            return None
        if node.is_section:
            return Slug(node.key)
        if node.parent is not None:
            return Slug(node.parent.key)
        return None

    def _open_new_page_dialog(self, parent: Slug | None) -> None:
        """Build and present the New Page dialog."""
        if self._vault is None:
            return
        self._new_page_parent = parent
        self._new_page_dialog = self._build_new_page_dialog(parent)
        self._new_page_dialog.present(self)
        if self._new_page_name_entry is not None:
            self._new_page_name_entry.grab_focus()
        self._update_new_page_state()

    def _build_new_page_dialog(self, parent: Slug | None) -> Adw.Dialog:
        """Build the New Page dialog and its fields."""
        dialog = Adw.Dialog(title="New Page")
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        cancel = Gtk.Button(label="Cancel")
        cancel.connect("clicked", lambda _button: dialog.close())
        create = Gtk.Button(label="Create")
        create.add_css_class("suggested-action")
        create.set_sensitive(False)
        create.connect("clicked", self._on_create_page)
        header.pack_start(cancel)
        header.pack_end(create)
        toolbar.add_top_bar(header)

        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        content.set_margin_top(24)
        content.set_margin_bottom(24)
        content.set_margin_start(24)
        content.set_margin_end(24)
        self._new_page_name_entry = Gtk.Entry(placeholder_text="Page name")
        self._new_page_name_entry.connect("changed", self._update_new_page_state)
        self._new_page_name_entry.connect(
            "activate",
            self._on_new_page_activate,
        )
        content.append(self._new_page_name_entry)

        location_keys = [key for key in sorted(self._nodes_by_key) if self._nodes_by_key[key].is_section]
        if parent is not None and parent.text not in location_keys:
            location_keys.append(parent.text)
        self._new_page_locations = [None, *(Slug(key) for key in location_keys)]
        labels = ["Wiki Folder"]
        labels.extend(location_keys)
        self._new_page_location_combo = Adw.ComboRow(title="Location")
        self._new_page_location_combo.set_model(Gtk.StringList.new(labels))
        try:
            selected = self._new_page_locations.index(parent)
        except ValueError:
            selected = 0
        self._new_page_location_combo.set_selected(selected)
        self._new_page_location_combo.connect(
            "notify::selected",
            self._update_new_page_state,
        )
        content.append(self._new_page_location_combo)

        self._new_page_preview = Gtk.Label(xalign=0)
        self._new_page_preview.add_css_class("dim-label")
        content.append(self._new_page_preview)
        self._new_page_error = Gtk.Label(xalign=0)
        self._new_page_error.add_css_class("error")
        self._new_page_error.set_wrap(True)
        content.append(self._new_page_error)

        toolbar.set_content(content)
        dialog.set_child(toolbar)
        self._new_page_create_button = create
        return dialog

    def _selected_new_page_parent(self) -> Slug | None:
        """Return the location selected in the New Page dialog."""
        if self._new_page_location_combo is None:
            return None
        index = self._new_page_location_combo.get_selected()
        if 0 <= index < len(self._new_page_locations):
            return self._new_page_locations[index]
        return None

    def _new_page_path(self, parent: Slug | None, name: str) -> str:
        """Return the path preview for a new page."""
        base = f"{parent.text}/" if parent is not None else ""
        return f"{base}{name}.md"

    def _new_page_collides(self, parent: Slug | None, name: str) -> bool:
        """Return whether a page name collides with an existing row."""
        target = f"{parent.text}/{name}" if parent is not None else name
        return target.casefold() in {key.casefold() for key in self._nodes_by_key}

    def _update_new_page_state(self, *_args: object) -> None:
        """Validate the New Page fields and update the preview."""
        if (
            self._new_page_name_entry is None
            or self._new_page_create_button is None
            or self._new_page_preview is None
            or self._new_page_error is None
        ):
            return
        name_text = self._new_page_name_entry.get_text().strip()
        parent = self._selected_new_page_parent()
        if name_text:
            self._new_page_preview.set_label(self._new_page_path(parent, name_text))
        else:
            self._new_page_preview.set_label("Enter a page name")
        try:
            PageName(name_text)
        except ValueError as error:
            self._new_page_error.set_label(str(error))
            self._new_page_create_button.set_sensitive(False)
            return
        if self._new_page_collides(parent, name_text):
            self._new_page_error.set_label("A page with that name already exists")
            self._new_page_create_button.set_sensitive(False)
            return
        self._new_page_error.set_label("")
        self._new_page_create_button.set_sensitive(True)

    def _on_new_page_activate(self, _entry: Gtk.Entry) -> None:
        """Create the page when Return is pressed and valid."""
        if self._new_page_create_button is not None and self._new_page_create_button.get_sensitive():
            self._on_create_page(self._new_page_create_button)

    def _on_create_page(self, _button: Gtk.Button) -> None:
        """Create the page and open it in edit mode."""
        if (
            self._vault is None
            or self._new_page_name_entry is None
            or self._new_page_create_button is None
            or not self._new_page_create_button.get_sensitive()
        ):
            return
        parent = self._selected_new_page_parent()
        try:
            name = PageName(self._new_page_name_entry.get_text().strip())
            page = CreatePage(
                FileSystemPageRepository(self._vault),
            ).execute(parent, name)
        except (OSError, ValueError) as error:
            if self._new_page_error is not None:
                self._new_page_error.set_label(str(error))
            return
        if self._new_page_dialog is not None:
            self._new_page_dialog.close()
        origin_key = self._current_node.key if self._current_node is not None else None
        self.set_vault(self._vault)
        node = self._nodes_by_key.get(page.slug.text)
        if node is not None:
            self._navigate(node)
            self._edit_created_slug = page.slug
            self._edit_origin_key = origin_key
            self.start_editing()
        self._show_toast("Page Created")

    def _on_rename_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Rename Page dialog for the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.is_section or node.page is None or self._is_newer_schema(node):
            return
        self._open_rename_page_dialog(Slug(node.key))

    def _open_rename_page_dialog(self, source: Slug) -> None:
        """Build and present the Rename Page dialog."""
        if self._vault is None:
            return
        self._rename_page_source = source
        self._rename_page_dialog = self._build_rename_page_dialog(source)
        self._rename_page_dialog.present(self)
        if self._rename_page_name_entry is not None:
            self._rename_page_name_entry.grab_focus()
            self._rename_page_name_entry.select_region(0, -1)
        self._update_rename_page_state()

    def _build_rename_page_dialog(self, source: Slug) -> Adw.Dialog:
        """Build the Rename Page dialog and its fields."""
        dialog = Adw.Dialog(title="Rename Page")
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        cancel = Gtk.Button(label="Cancel")
        cancel.connect("clicked", lambda _button: dialog.close())
        rename = Gtk.Button(label="Rename")
        rename.add_css_class("suggested-action")
        rename.set_sensitive(False)
        rename.connect("clicked", self._on_execute_rename)
        header.pack_start(cancel)
        header.pack_end(rename)
        toolbar.add_top_bar(header)

        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        content.set_margin_top(24)
        content.set_margin_bottom(24)
        content.set_margin_start(24)
        content.set_margin_end(24)
        self._rename_page_name_entry = Gtk.Entry(placeholder_text="Page name")
        self._rename_page_name_entry.set_text(source.leaf.text)
        self._rename_page_name_entry.connect(
            "changed",
            self._update_rename_page_state,
        )
        self._rename_page_name_entry.connect(
            "activate",
            self._on_rename_activate,
        )
        content.append(self._rename_page_name_entry)
        self._rename_page_preview = Gtk.Label(xalign=0)
        self._rename_page_preview.add_css_class("dim-label")
        content.append(self._rename_page_preview)
        self._rename_page_impact = Gtk.Label(xalign=0)
        self._rename_page_impact.add_css_class("dim-label")
        self._rename_page_impact.set_wrap(True)
        content.append(self._rename_page_impact)
        self._rename_page_error = Gtk.Label(xalign=0)
        self._rename_page_error.add_css_class("error")
        self._rename_page_error.set_wrap(True)
        content.append(self._rename_page_error)
        toolbar.set_content(content)
        dialog.set_child(toolbar)
        self._rename_page_button = rename
        return dialog

    def _rename_destination(self, source: Slug, name: str) -> Slug:
        """Return the destination slug for a rename."""
        parent = source.parent
        if parent is None:
            return Slug(name)
        return parent.child(PageName(name))

    def _rename_collides(self, source: Slug, name: str) -> bool:
        """Return whether a rename would collide with another row."""
        destination = self._rename_destination(source, name)
        key = destination.text.casefold()
        if key == source.text.casefold():
            return False
        return key in {existing.casefold() for existing in self._nodes_by_key}

    def _update_rename_page_state(self, *_args: object) -> None:
        """Validate the rename fields and update the impact summary."""
        if (
            self._vault is None
            or self._rename_page_source is None
            or self._rename_page_name_entry is None
            or self._rename_page_button is None
            or self._rename_page_preview is None
            or self._rename_page_impact is None
            or self._rename_page_error is None
        ):
            return
        source = self._rename_page_source
        name = self._rename_page_name_entry.get_text().strip()
        if name:
            parent = source.parent
            preview = f"{parent.text}/{name}.md" if parent is not None else f"{name}.md"
        else:
            preview = ""
        self._rename_page_preview.set_label(preview)
        try:
            PageName(name)
        except ValueError as error:
            self._rename_page_error.set_label(str(error))
            self._rename_page_impact.set_label("")
            self._rename_page_button.set_sensitive(False)
            return
        if name == source.leaf.text:
            self._rename_page_error.set_label("Enter a different page name")
            self._rename_page_impact.set_label("")
            self._rename_page_button.set_sensitive(False)
            return
        if self._rename_collides(source, name):
            self._rename_page_error.set_label(
                "A page with that name already exists",
            )
            self._rename_page_impact.set_label("")
            self._rename_page_button.set_sensitive(False)
            return
        try:
            summary = RenamePage(
                FileSystemPageRepository(self._vault),
                SourceSpanLinkScanner(),
            ).preview(source, PageName(name))
        except (OSError, ValueError) as error:
            self._rename_page_error.set_label(str(error))
            self._rename_page_impact.set_label("")
            self._rename_page_button.set_sensitive(False)
            return
        self._rename_page_error.set_label("")
        impact = f"{summary.pages_moved} page(s), {summary.links_updated} link(s) will update"
        if summary.unmanaged_links:
            impact += f"; {summary.unmanaged_links} unmanaged HTML link(s)"
        self._rename_page_impact.set_label(impact)
        self._rename_page_button.set_sensitive(True)

    def _on_rename_activate(self, _entry: Gtk.Entry) -> None:
        """Rename when Return is pressed and valid."""
        if self._rename_page_button is not None and self._rename_page_button.get_sensitive():
            self._on_execute_rename(self._rename_page_button)

    def _set_operation_busy(self, *, busy: bool) -> None:
        """Disable navigation and editing while a rewrite runs."""
        self._operation_busy = busy
        sensitive = not busy
        for widget in (
            self._edit_toggle,
            self._menu_button,
            self._search_button,
            self._new_page_button,
            self._sidebar_list,
        ):
            widget.set_sensitive(sensitive)
        if not busy:
            self._cancel_operation_progress()
            return
        self._close_context_menus()
        self._cancel_operation_progress()
        self._operation_progress_used = False
        self._operation_progress.set_fraction(0.0)
        self._operation_progress_timeout = GLib.timeout_add(
            self._operation_progress_delay,
            self._reveal_operation_progress,
        )

    def _cancel_operation_progress(self) -> None:
        """Cancel a pending progress reveal."""
        if self._operation_progress_timeout:
            GLib.source_remove(self._operation_progress_timeout)
            self._operation_progress_timeout = 0

    def _reveal_operation_progress(self) -> bool:
        """Reveal the thin progress bar after the delay."""
        self._operation_progress_timeout = 0
        if self._operation_busy:
            self._operation_progress_used = True
            self._operation_progress.set_visible(True)
            self._operation_progress.pulse()
        return False

    def _set_operation_progress(self, done: int, total: int) -> bool:
        """Update the rewrite progress from the main loop."""
        if total > 0 and self._operation_progress.get_visible():
            self._operation_progress.set_fraction(min(done / total, 1.0))
        return False

    def _run_vault_operation(
        self,
        operation: Callable[[Callable[[int, int], None]], OperationSummary],
        on_success: Callable[[OperationSummary], None],
    ) -> None:
        """Run a vault rewrite on a worker and update the UI on completion."""
        if self._operation_busy or not self._flush_autosave():
            return
        self._pending_undo = None
        if self._watcher is not None:
            self._watcher.stop()
            self._watcher = None
        self._set_operation_busy(busy=True)

        def report(done: int, total: int) -> None:
            GLib.idle_add(self._set_operation_progress, done, total)

        def work() -> None:
            try:
                summary = operation(report)
            except (OSError, ValueError) as error:
                GLib.idle_add(self._fail_vault_operation, str(error))
            else:
                GLib.idle_add(self._finish_vault_operation, summary, on_success)

        threading.Thread(target=work, daemon=True).start()

    def _finish_vault_operation(
        self,
        summary: OperationSummary,
        on_success: Callable[[OperationSummary], None],
    ) -> bool:
        """Restore the UI and report a completed rewrite."""
        self._operation_progress.set_visible(False)
        self._operation_progress.set_fraction(0.0)
        self._set_operation_busy(busy=False)
        self._last_operation_summary = summary
        on_success(summary)
        if self._watcher is None:
            self._restart_watcher()
        pending = self._pending_undo
        self._pending_undo = None
        if pending is not None:
            self._show_undo_toast(pending)
        else:
            self._show_toast(
                f"{summary.links_updated} links updated in {summary.pages_moved} pages",
            )
        if summary.unmanaged_details:
            self._show_unmanaged_report(summary.unmanaged_details)
        return False

    def _fail_vault_operation(self, message: str) -> bool:
        """Show the failure banner after a rolled-back rewrite."""
        self._operation_progress.set_visible(False)
        self._operation_progress.set_fraction(0.0)
        self._set_operation_busy(busy=False)
        self._restart_watcher()
        self._banner.set_title(
            f"Operation failed; changes were rolled back: {message}",
        )
        self._banner.set_revealed(True)
        return False

    def _show_undo_toast(self, entry: UndoEntry) -> None:
        """Show a toast whose Undo button reverses the operation."""
        toast = Adw.Toast(title=entry.message, button_label="Undo")
        toast.connect("button-clicked", lambda _toast: self._run_undo(entry))
        toast.connect("dismissed", lambda _toast: self._clear_undo(entry))
        self._last_undo = entry
        self._undo_toast = toast
        self._last_toast = entry.message
        self._toast_overlay.add_toast(toast)

    def _run_undo(self, entry: UndoEntry) -> None:
        """Run a journaled inverse operation."""
        if entry is not self._last_undo:
            return
        self._last_undo = None
        self._undo_toast = None
        vault = self._vault

        def on_success(_summary: OperationSummary) -> None:
            if vault is None:
                return
            self.set_vault(vault)
            node = self._nodes_by_key.get(entry.target_key) if entry.target_key is not None else None
            if node is not None:
                self._navigate(node)

        self._run_vault_operation(entry.operation, on_success)

    def _clear_undo(self, entry: UndoEntry) -> None:
        """Drop an expired undo entry and its backup."""
        if entry is not self._last_undo:
            return
        self._last_undo = None
        self._undo_toast = None
        if entry.cleanup is not None:
            entry.cleanup()

    def _show_unmanaged_report(self, details: tuple[str, ...]) -> None:
        """Show the raw HTML links left untouched."""
        dialog = Adw.AlertDialog(
            heading="Unmanaged Links",
            body="\n".join(details[:20]),
        )
        dialog.add_response("close", "Close")
        dialog.set_close_response("close")
        self._unmanaged_dialog = dialog
        dialog.present(self)

    def _on_execute_rename(self, _button: Gtk.Button) -> None:
        """Execute the rename, reload the vault, and report the summary."""
        if (
            self._vault is None
            or self._rename_page_source is None
            or self._rename_page_name_entry is None
            or self._rename_page_button is None
            or not self._rename_page_button.get_sensitive()
        ):
            return
        source = self._rename_page_source
        name = PageName(self._rename_page_name_entry.get_text().strip())
        vault = cast("pathlib.Path", self._vault)
        destination = self._rename_destination(source, name.text)
        repository = FileSystemPageRepository(vault)
        scanner = SourceSpanLinkScanner()
        if self._rename_page_dialog is not None:
            self._rename_page_dialog.close()

        def operation(progress: Callable[[int, int], None]) -> OperationSummary:
            return RenamePage(repository, scanner).execute(
                source,
                name,
                progress=progress,
            )

        def on_success(_summary: OperationSummary) -> None:
            self.set_vault(vault)
            node = self._nodes_by_key.get(destination.text)
            if node is not None:
                self._navigate(node)
            self._pending_undo = UndoEntry(
                message=(f"Page Renamed — {_summary.links_updated} links updated in {_summary.pages_moved} pages"),
                target_key=source.text,
                operation=lambda progress: RenamePage(repository, scanner).execute(
                    destination,
                    source.leaf,
                    progress=progress,
                ),
            )

        self._run_vault_operation(operation, on_success)

    def _on_move_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Move Page dialog for the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.is_section or node.page is None or self._is_newer_schema(node):
            return
        self._open_move_page_dialog(Slug(node.key))

    def _open_move_page_dialog(self, source: Slug) -> None:
        """Build and present the Move Page dialog."""
        if self._vault is None:
            return
        self._move_page_source = source
        self._move_page_dialog = self._build_move_page_dialog(source)
        self._move_page_dialog.present(self)
        self._update_move_page_state()

    def _build_move_page_dialog(self, source: Slug) -> Adw.Dialog:
        """Build the Move Page dialog and its fields."""
        dialog = Adw.Dialog(title="Move Page")
        toolbar = Adw.ToolbarView()
        header = Adw.HeaderBar()
        cancel = Gtk.Button(label="Cancel")
        cancel.connect("clicked", lambda _button: dialog.close())
        move = Gtk.Button(label="Move")
        move.add_css_class("suggested-action")
        move.set_sensitive(False)
        move.connect("clicked", self._on_execute_move)
        header.pack_start(cancel)
        header.pack_end(move)
        toolbar.add_top_bar(header)

        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        content.set_margin_top(24)
        content.set_margin_bottom(24)
        content.set_margin_start(24)
        content.set_margin_end(24)
        self._move_page_destinations = []
        current_parent = source.parent
        if current_parent is not None:
            self._move_page_destinations.append(None)
        for key in sorted(self._nodes_by_key):
            node = self._nodes_by_key[key]
            if not node.is_section:
                continue
            if current_parent is not None and key == current_parent.text:
                continue
            if key == source.text or key.startswith(f"{source.text}/"):
                continue
            self._move_page_destinations.append(Slug(key))
        labels = [
            "Wiki Folder" if destination is None else destination.text for destination in self._move_page_destinations
        ]
        self._move_page_location_combo = Adw.ComboRow(title="Destination")
        self._move_page_location_combo.set_model(Gtk.StringList.new(labels))
        self._move_page_location_combo.set_selected(0)
        self._move_page_location_combo.connect(
            "notify::selected",
            self._update_move_page_state,
        )
        content.append(self._move_page_location_combo)
        self._move_page_preview = Gtk.Label(xalign=0)
        self._move_page_preview.add_css_class("dim-label")
        content.append(self._move_page_preview)
        self._move_page_impact = Gtk.Label(xalign=0)
        self._move_page_impact.add_css_class("dim-label")
        self._move_page_impact.set_wrap(True)
        content.append(self._move_page_impact)
        self._move_page_error = Gtk.Label(xalign=0)
        self._move_page_error.add_css_class("error")
        self._move_page_error.set_wrap(True)
        content.append(self._move_page_error)
        toolbar.set_content(content)
        dialog.set_child(toolbar)
        self._move_page_button = move
        return dialog

    def _selected_move_destination(self) -> Slug | None:
        """Return the selected destination parent, or none for the root."""
        if self._move_page_location_combo is None:
            return None
        index = self._move_page_location_combo.get_selected()
        if 0 <= index < len(self._move_page_destinations):
            return self._move_page_destinations[index]
        return None

    @staticmethod
    def _move_page_path(source: Slug, destination: Slug | None) -> str:
        """Return the path preview for a move."""
        if destination is None:
            return f"{source.leaf.text}.md"
        return f"{destination.text}/{source.leaf.text}.md"

    def _update_move_page_state(self, *_args: object) -> None:
        """Validate the move fields and update the impact summary."""
        if (
            self._vault is None
            or self._move_page_source is None
            or self._move_page_button is None
            or self._move_page_preview is None
            or self._move_page_impact is None
            or self._move_page_error is None
        ):
            return
        source = self._move_page_source
        destination = self._selected_move_destination()
        self._move_page_preview.set_label(
            self._move_page_path(source, destination),
        )
        if destination is None and source.parent is None:
            self._move_page_error.set_label("Choose another location")
            self._move_page_impact.set_label("")
            self._move_page_button.set_sensitive(False)
            return
        try:
            summary = MovePage(
                FileSystemPageRepository(self._vault),
                SourceSpanLinkScanner(),
            ).preview(source, destination)
        except (OSError, ValueError) as error:
            self._move_page_error.set_label(str(error))
            self._move_page_impact.set_label("")
            self._move_page_button.set_sensitive(False)
            return
        self._move_page_error.set_label("")
        impact = f"{summary.pages_moved} page(s), {summary.links_updated} link(s) will update"
        if summary.unmanaged_links:
            impact += f"; {summary.unmanaged_links} unmanaged HTML link(s)"
        self._move_page_impact.set_label(impact)
        self._move_page_button.set_sensitive(True)

    def _on_execute_move(self, _button: Gtk.Button) -> None:
        """Execute the move, reload the vault, and report the summary."""
        if (
            self._vault is None
            or self._move_page_source is None
            or self._move_page_button is None
            or not self._move_page_button.get_sensitive()
        ):
            return
        source = self._move_page_source
        destination = self._selected_move_destination()
        vault = cast("pathlib.Path", self._vault)
        new_slug = destination.child(source.leaf) if destination is not None else Slug(source.leaf.text)
        repository = FileSystemPageRepository(vault)
        scanner = SourceSpanLinkScanner()
        if self._move_page_dialog is not None:
            self._move_page_dialog.close()

        def operation(progress: Callable[[int, int], None]) -> OperationSummary:
            return MovePage(repository, scanner).execute(
                source,
                destination,
                progress=progress,
            )

        def on_success(_summary: OperationSummary) -> None:
            self.set_vault(vault)
            node = self._nodes_by_key.get(new_slug.text)
            if node is not None:
                self._navigate(node)
            self._pending_undo = UndoEntry(
                message=(f"Page Moved — {_summary.links_updated} links updated in {_summary.pages_moved} pages"),
                target_key=source.text,
                operation=lambda progress: MovePage(repository, scanner).execute(
                    new_slug,
                    source.parent,
                    progress=progress,
                ),
            )

        self._run_vault_operation(operation, on_success)

    def _on_rename_section(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Rename Section dialog for the current section."""
        del action, parameter
        node = self._current_node
        if node is None or not node.is_section:
            return
        self._open_section_dialog("rename", VaultPath(node.key))

    def _on_move_section(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Move Section dialog for the current section."""
        del action, parameter
        node = self._current_node
        if node is None or not node.is_section:
            return
        self._open_section_dialog("move", VaultPath(node.key))

    def _open_section_dialog(self, mode: str, source: VaultPath) -> None:
        """Build and present a section rename or move dialog."""
        if self._vault is None:
            return
        self._section_dialog_mode = mode
        self._section_dialog_source = source
        self._section_dialog = self._build_section_dialog(mode, source)
        self._section_dialog.present(self)
        if mode == "rename" and self._section_name_entry is not None:
            self._section_name_entry.grab_focus()
            self._section_name_entry.select_region(0, -1)
        self._update_section_dialog_state()

    def _build_section_dialog(self, mode: str, source: VaultPath) -> Adw.Dialog:
        """Build the section rename or move dialog."""
        title = "Rename Section" if mode == "rename" else "Move Section"
        label = "Rename" if mode == "rename" else "Move"
        dialog = Adw.Dialog(title=title)
        toolbar = Adw.ToolbarView()
        toolbar.add_top_bar(self._section_dialog_header(dialog, label))
        toolbar.set_content(self._section_dialog_content(mode, source))
        dialog.set_child(toolbar)
        return dialog

    def _section_dialog_header(
        self,
        dialog: Adw.Dialog,
        label: str,
    ) -> Gtk.HeaderBar:
        """Build the Cancel/confirm header for a section dialog."""
        header = Gtk.HeaderBar()
        cancel = Gtk.Button(label="Cancel")
        cancel.connect("clicked", lambda _button: dialog.close())
        action_button = Gtk.Button(label=label)
        action_button.add_css_class("suggested-action")
        action_button.set_sensitive(False)
        action_button.connect("clicked", self._on_execute_section)
        header.pack_start(cancel)
        header.pack_end(action_button)
        self._section_button = action_button
        return header

    def _section_dialog_content(
        self,
        mode: str,
        source: VaultPath,
    ) -> Gtk.Box:
        """Build the fields and feedback for a section dialog."""
        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        content.set_margin_top(24)
        content.set_margin_bottom(24)
        content.set_margin_start(24)
        content.set_margin_end(24)
        if mode == "rename":
            self._add_section_name_field(content, source)
        else:
            self._add_section_location_field(content, source)
        self._add_section_feedback(content)
        return content

    def _add_section_name_field(
        self,
        content: Gtk.Box,
        source: VaultPath,
    ) -> None:
        """Add the section name entry."""
        self._section_name_entry = Gtk.Entry(placeholder_text="Section name")
        self._section_name_entry.set_text(source.path.name)
        self._section_name_entry.connect(
            "changed",
            self._update_section_dialog_state,
        )
        self._section_name_entry.connect("activate", self._on_section_activate)
        content.append(self._section_name_entry)
        self._section_location_combo = None

    def _add_section_location_field(
        self,
        content: Gtk.Box,
        source: VaultPath,
    ) -> None:
        """Add the section destination picker."""
        self._section_name_entry = None
        self._section_destinations = []
        current_parent = source.parent
        if current_parent is not None and not current_parent.is_root:
            self._section_destinations.append(None)
        source_text = source.as_posix()
        for key in sorted(self._nodes_by_key):
            node = self._nodes_by_key[key]
            if not node.is_section:
                continue
            if current_parent is not None and key == current_parent.as_posix():
                continue
            if key == source_text or key.startswith(f"{source_text}/"):
                continue
            self._section_destinations.append(VaultPath(key))
        labels = [
            "Wiki Folder" if destination is None else destination.as_posix()
            for destination in self._section_destinations
        ]
        self._section_location_combo = Adw.ComboRow(title="Destination")
        self._section_location_combo.set_model(Gtk.StringList.new(labels))
        self._section_location_combo.set_selected(0)
        self._section_location_combo.connect(
            "notify::selected",
            self._update_section_dialog_state,
        )
        location_list = Gtk.ListBox()
        location_list.add_css_class("boxed-list")
        location_list.append(self._section_location_combo)
        content.append(location_list)

    def _add_section_feedback(self, content: Gtk.Box) -> None:
        """Add the path preview, impact summary, and error label."""
        self._section_preview = Gtk.Label(xalign=0)
        self._section_preview.add_css_class("dim-label")
        content.append(self._section_preview)
        self._section_impact = Gtk.Label(xalign=0)
        self._section_impact.add_css_class("dim-label")
        self._section_impact.set_wrap(True)
        content.append(self._section_impact)
        self._section_error = Gtk.Label(xalign=0)
        self._section_error.add_css_class("error")
        self._section_error.set_wrap(True)
        content.append(self._section_error)

    def _selected_section_destination(self) -> VaultPath | None:
        """Return the selected section destination, or none for the root."""
        if self._section_location_combo is None:
            return None
        index = self._section_location_combo.get_selected()
        if 0 <= index < len(self._section_destinations):
            return self._section_destinations[index]
        return None

    @staticmethod
    def _section_rename_path(source: VaultPath, name: str) -> VaultPath:
        """Return the destination path for a section rename."""
        parent = source.parent
        return parent.child(name) if parent is not None else VaultPath(name)

    def _section_collides(self, source: VaultPath, destination: VaultPath) -> bool:
        """Return whether a section destination collides with another row."""
        key = destination.as_posix().casefold()
        if key == source.as_posix().casefold():
            return False
        return key in {existing.casefold() for existing in self._nodes_by_key}

    def _update_section_dialog_state(self, *_args: object) -> None:
        """Validate the section dialog and update the impact summary."""
        if (
            self._vault is None
            or self._section_dialog_source is None
            or self._section_button is None
            or self._section_preview is None
            or self._section_impact is None
            or self._section_error is None
        ):
            return
        if self._section_dialog_mode == "rename":
            self._update_section_rename_state()
        else:
            self._update_section_move_state()

    def _update_section_rename_state(self) -> None:
        """Validate a section rename and show its impact."""
        source = self._section_dialog_source
        entry = self._section_name_entry
        preview = self._section_preview
        vault = self._vault
        if source is None or entry is None or preview is None or vault is None:
            return
        name = entry.get_text().strip()
        try:
            PageName(name)
        except ValueError as error:
            self._fail_section(str(error))
            return
        destination = self._section_rename_path(source, name)
        preview.set_label(f"{destination.as_posix()}/")
        if name == source.path.name:
            self._fail_section("Enter a different section name")
            return
        if self._section_collides(source, destination):
            self._fail_section("A section with that name already exists")
            return
        try:
            summary = RenameSection(
                FileSystemPageRepository(vault),
                SourceSpanLinkScanner(),
            ).preview(source, PageName(name))
        except (OSError, ValueError) as error:
            self._fail_section(str(error))
            return
        self._show_section_summary(summary)

    def _update_section_move_state(self) -> None:
        """Validate a section move and show its impact."""
        source = self._section_dialog_source
        preview = self._section_preview
        vault = self._vault
        if source is None or preview is None or vault is None:
            return
        destination = self._selected_section_destination()
        label = f"{source.path.name}/" if destination is None else f"{destination.as_posix()}/{source.path.name}/"
        preview.set_label(label)
        if destination is None and source.parent is None:
            self._fail_section("Choose another location")
            return
        try:
            summary = MoveSection(
                FileSystemPageRepository(vault),
                SourceSpanLinkScanner(),
            ).preview(source, destination)
        except (OSError, ValueError) as error:
            self._fail_section(str(error))
            return
        self._show_section_summary(summary)

    def _fail_section(self, message: str) -> None:
        """Show a section validation failure."""
        if self._section_error is None or self._section_impact is None or self._section_button is None:
            return
        self._section_error.set_label(message)
        self._section_impact.set_label("")
        self._section_button.set_sensitive(False)

    def _show_section_summary(self, summary: OperationSummary) -> None:
        """Show the section impact summary and enable the action."""
        if self._section_error is None or self._section_impact is None or self._section_button is None:
            return
        self._section_error.set_label("")
        impact = f"{summary.pages_moved} page(s), {summary.links_updated} link(s) will update"
        if summary.unmanaged_links:
            impact += f"; {summary.unmanaged_links} unmanaged HTML link(s)"
        self._section_impact.set_label(impact)
        self._section_button.set_sensitive(True)

    def _on_section_activate(self, _entry: Gtk.Entry) -> None:
        """Run the section action when Return is pressed and valid."""
        if self._section_button is not None and self._section_button.get_sensitive():
            self._on_execute_section(self._section_button)

    def _on_execute_section(self, _button: Gtk.Button) -> None:
        """Execute the section rename or move and report the summary."""
        if (
            self._vault is None
            or self._section_dialog_source is None
            or self._section_button is None
            or not self._section_button.get_sensitive()
        ):
            return
        source = self._section_dialog_source
        mode = self._section_dialog_mode
        destination = self._selected_section_destination()
        vault = cast("pathlib.Path", self._vault)
        repository = FileSystemPageRepository(vault)
        scanner = SourceSpanLinkScanner()
        if mode == "rename":
            if self._section_name_entry is None:
                return
            name = PageName(self._section_name_entry.get_text().strip())
            new_path = self._section_rename_path(source, name.text)

            def operation(progress: Callable[[int, int], None]) -> OperationSummary:
                return RenameSection(repository, scanner).execute(
                    source,
                    name,
                    progress=progress,
                )
        else:
            new_path = destination.child(source.path.name) if destination is not None else VaultPath(source.path.name)

            def operation(progress: Callable[[int, int], None]) -> OperationSummary:
                return MoveSection(repository, scanner).execute(
                    source,
                    destination,
                    progress=progress,
                )

        if self._section_dialog is not None:
            self._section_dialog.close()

        def on_success(_summary: OperationSummary) -> None:
            self.set_vault(vault)
            node = self._nodes_by_key.get(new_path.as_posix())
            if node is not None:
                self._navigate(node)
            if mode == "rename":
                self._pending_undo = UndoEntry(
                    message=(
                        f"Section Renamed — {_summary.links_updated} links updated in {_summary.pages_moved} pages"
                    ),
                    target_key=source.as_posix(),
                    operation=lambda progress: RenameSection(
                        repository,
                        scanner,
                    ).execute(new_path, PageName(source.path.name), progress=progress),
                )
            else:
                self._pending_undo = UndoEntry(
                    message=(f"Section Moved — {_summary.links_updated} links updated in {_summary.pages_moved} pages"),
                    target_key=source.as_posix(),
                    operation=lambda progress: MoveSection(
                        repository,
                        scanner,
                    ).execute(new_path, source.parent, progress=progress),
                )

        self._run_vault_operation(operation, on_success)

    def _on_delete_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the delete confirmation for the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.is_section or node.page is None or self._is_newer_schema(node):
            return
        self._open_delete_dialog("page", Slug(node.key))

    def _on_delete_section(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the delete confirmation for the current section."""
        del action, parameter
        node = self._current_node
        if node is None or not node.is_section:
            return
        self._open_delete_dialog("section", VaultPath(node.key))

    def _open_delete_dialog(self, mode: str, source: Slug | VaultPath) -> None:
        """Preview and present the delete confirmation."""
        if self._vault is None:
            return
        repository = FileSystemPageRepository(self._vault)
        scanner = SourceSpanLinkScanner()
        try:
            if mode == "page":
                if not isinstance(source, Slug):
                    return
                summary = DeletePage(repository, scanner).preview(source)
                name = source.leaf.text
            else:
                if not isinstance(source, VaultPath):
                    return
                summary = DeleteSection(repository, scanner).preview(source)
                name = source.path.name
        except (OSError, ValueError) as error:
            self._show_toast(str(error))
            return
        self._delete_mode = mode
        self._delete_source = source
        noun = "Page" if mode == "page" else "Section"
        body = (
            f"\u201c{name}\u201d will be moved to the trash.\n\n"
            f"{summary.pages} page(s) and {summary.assets} attachment(s) "
            "will be removed.\n"
            f"{summary.links} link(s) point at this content and will break."
        )
        dialog = Adw.AlertDialog(heading=f"Delete {noun}?", body=body)
        dialog.add_response("cancel", "Cancel")
        dialog.add_response("delete", "Delete")
        dialog.set_response_appearance(
            "delete",
            Adw.ResponseAppearance.DESTRUCTIVE,
        )
        dialog.set_close_response("cancel")
        dialog.set_default_response("cancel")
        dialog.connect("response", self._on_delete_response)
        self._delete_dialog = dialog
        dialog.present(self)

    def _on_delete_response(
        self,
        _dialog: Adw.AlertDialog,
        response: str,
    ) -> None:
        """Trash the confirmed content and refresh the window."""
        if response != "delete" or self._vault is None:
            return
        source = self._delete_source
        if source is None:
            return
        repository = FileSystemPageRepository(self._vault)
        scanner = SourceSpanLinkScanner()
        backup = DeletionBackup(
            self._vault,
            pathlib.Path(tempfile.mkdtemp(prefix="cartapacio-undo-")),
        )
        try:
            if self._delete_mode == "page":
                if not isinstance(source, Slug):
                    return
                backup.backup_page(source)
                summary = DeletePage(repository, scanner).execute(source)
                parent = source.parent
                parent_key = parent.text if parent is not None else None
                message = "Page Deleted"
                target_key = source.text

                def restore(progress: Callable[[int, int], None]) -> OperationSummary:
                    del progress
                    backup.restore_page(source)
                    backup.cleanup()
                    return OperationSummary(pages_moved=summary.pages)

            else:
                if not isinstance(source, VaultPath):
                    return
                backup.backup_section(source)
                summary = DeleteSection(repository, scanner).execute(source)
                parent = source.parent
                parent_key = None if parent is None or parent.is_root else parent.as_posix()
                message = "Section Deleted"
                target_key = source.as_posix()

                def restore(progress: Callable[[int, int], None]) -> OperationSummary:
                    del progress
                    backup.restore_section(source)
                    backup.cleanup()
                    return OperationSummary(pages_moved=summary.pages)

        except (OSError, ValueError) as error:
            backup.cleanup()
            self._show_toast(str(error))
            return
        self.set_vault(self._vault)
        self._search_index = None
        node = self._nodes_by_key.get(parent_key) if parent_key else None
        if node is not None:
            self._navigate(node)
        self._show_undo_toast(
            UndoEntry(
                message=message,
                target_key=target_key,
                operation=restore,
                cleanup=backup.cleanup,
            ),
        )

    def _on_add_attachment(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Ask for a file to attach to the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.is_section or node.page is None or self._vault is None:
            return
        if self._is_newer_schema(node):
            return
        self._attachment_dialog = Gtk.FileDialog(title="Add Attachment")
        self._attachment_dialog.open(self, None, self._on_attachment_selected)

    def _on_attachment_selected(
        self,
        dialog: Gtk.FileDialog,
        result: Gio.AsyncResult,
    ) -> None:
        """Add the file chosen from the attachment dialog."""
        try:
            file = dialog.open_finish(result)
        except GLib.Error:
            return
        path = file.get_path()
        if path is not None:
            self.add_attachment(pathlib.Path(path))

    def add_attachment(self, source: pathlib.Path) -> bool:
        """Copy a file into the current page and insert its Markdown link."""
        node = self._current_node
        if node is None or node.is_section or node.page is None or self._vault is None:
            return False
        if self._is_newer_schema(node):
            return False
        slug = Slug(node.key)
        try:
            size = source.stat().st_size
        except OSError as error:
            self._show_toast(str(error))
            return False
        if size >= _ATTACHMENT_PROGRESS_THRESHOLD:
            self._start_attachment_copy(slug, source)
            return True
        try:
            attachment = AddAttachment(
                FileSystemPageRepository(self._vault),
            ).execute(slug, source)
        except (OSError, ValueError) as error:
            self._show_toast(str(error))
            return False
        self._finish_attachment(attachment)
        return True

    def _start_attachment_copy(self, slug: Slug, source: pathlib.Path) -> None:
        """Copy a large attachment on a worker thread with progress."""
        vault = self._vault
        if vault is None:
            return
        self._attachment_progress_used = True
        self._attachment_progress.set_visible(True)
        self._attachment_progress.set_fraction(0.0)

        def report(copied: int, total: int) -> None:
            GLib.idle_add(self._set_attachment_progress, copied, total)

        def work() -> None:
            try:
                attachment = AddAttachment(
                    FileSystemPageRepository(vault),
                ).execute(slug, source, progress=report)
            except (OSError, ValueError) as error:
                GLib.idle_add(self._fail_attachment, str(error))
            else:
                GLib.idle_add(self._finish_attachment_async, attachment)

        threading.Thread(target=work, daemon=True).start()

    def _set_attachment_progress(self, copied: int, total: int) -> bool:
        """Update the attachment progress bar from the main loop."""
        if total > 0:
            self._attachment_progress.set_fraction(min(copied / total, 1.0))
        return False

    def _finish_attachment_async(self, attachment: Attachment) -> bool:
        """Finish a worker-thread copy on the main loop."""
        self._attachment_progress.set_visible(False)
        self._attachment_progress.set_fraction(0.0)
        self._finish_attachment(attachment)
        return False

    def _fail_attachment(self, message: str) -> bool:
        """Report a failed worker-thread copy."""
        self._attachment_progress.set_visible(False)
        self._attachment_progress.set_fraction(0.0)
        self._show_toast(message)
        return False

    def _finish_attachment(self, attachment: Attachment) -> None:
        """Insert the link, reload the tree, and confirm the addition."""
        self._editor_view.insert_markdown_link(
            attachment.name,
            attachment.link,
            image=attachment.is_image,
        )
        self._edit_toggle.set_active(True)
        self._flush_autosave()
        vault = self._vault
        if vault is not None:
            self.set_vault(vault)
            node = self._nodes_by_key.get(attachment.slug.text)
            if node is not None:
                self._navigate(node)
                self.start_editing()
        self._show_toast("Attachment Added")

    def _on_attachment_drop(
        self,
        _target: Gtk.DropTarget,
        value: Gdk.FileList,
        _x: float,
        _y: float,
    ) -> bool:
        """Add files dropped on the page area."""
        return self.add_dropped_files(value)

    def add_dropped_files(self, value: object) -> bool:
        """Add every file in a dropped file list."""
        if self._current_node is None or self._current_node.page is None:
            return False
        get_files = getattr(value, "get_files", None)
        if get_files is None:
            return False
        added = False
        for file in get_files():
            path = file.get_path()
            if path is not None:
                added = self.add_attachment(pathlib.Path(path)) or added
        return added

    def _build_attachment_drop(self) -> Gtk.DropTarget:
        """Build a file drop target for the page area."""
        target = Gtk.DropTarget.new(Gdk.FileList, Gdk.DragAction.COPY)
        target.connect("drop", self._on_attachment_drop)
        return target

    def _on_go_back(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Navigate back."""
        del action, parameter
        self._go_back()

    def _on_go_forward(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Navigate forward."""
        del action, parameter
        self._go_forward()

    def _on_go_parent(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Navigate to the parent."""
        del action, parameter
        self._go_parent()

    def _on_search(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Toggle the search bar."""
        del action, parameter
        if self._search_open:
            self.close_search()
        else:
            self.open_search()

    def open_search(self) -> None:
        """Show the search bar and focus its entry."""
        if not self._search_open:
            self._search_previous_state = self._content_stack.get_visible_child_name()
            self._search_open = True
        self._search_bar.set_property("search-mode-enabled", True)
        self._search_entry.grab_focus()
        text = self._search_entry.get_text().strip()
        if text:
            self._run_search(text)

    def close_search(self) -> None:
        """Close search and restore the previous content."""
        if not self._search_open:
            self._search_bar.set_property("search-mode-enabled", False)
            return
        self._search_open = False
        self._search_bar.set_property("search-mode-enabled", False)
        self._cancel_search_timeout()
        state = self._search_previous_state
        self._search_previous_state = None
        if state and state != _SEARCH:
            self._content_stack.set_visible_child_name(state)

    def _on_search_mode_changed(
        self,
        bar: Gtk.SearchBar,
        _parameter: object,
    ) -> None:
        """Close search when the bar is dismissed."""
        if not bar.get_property("search-mode-enabled"):
            self.close_search()

    def _on_stop_search(self, _entry: Gtk.SearchEntry) -> None:
        """Close search on Escape."""
        self.close_search()

    def _on_search_changed(self, entry: Gtk.SearchEntry) -> None:
        """Debounce a search as the entry text changes."""
        self._cancel_search_timeout()
        text = entry.get_text().strip()
        if not text:
            self._restore_search_previous()
            return
        self._search_timeout_id = GLib.timeout_add(
            150,
            self._run_search_timeout,
        )

    def _run_search_timeout(self) -> bool:
        """Run the debounced search."""
        self._search_timeout_id = 0
        self._run_search(self._search_entry.get_text())
        return False

    def _run_search(self, text: str) -> None:
        """Query the index and show results."""
        text = text.strip()
        if not text:
            return
        index = self._ensure_search_index()
        if index is None:
            return
        self._populate_search(index.query(text), text)

    def _ensure_search_index(self) -> SqliteSearchIndex | None:
        """Build the per-vault index on first use."""
        if self._vault is None:
            return None
        if self._search_index is None:
            self._search_index = SqliteSearchIndex(self._vault)
            self._search_index.rebuild(self._pages)
        return self._search_index

    def _populate_search(
        self,
        results: tuple[SearchResult, ...],
        text: str,
    ) -> None:
        """Store the full result set and render it with the active filter."""
        self._search_all_results = results
        self._search_text = text
        self._render_search_results()

    def _render_search_results(self) -> None:
        """Fill the results list from the last search and filter."""
        text = self._search_text
        results = self._filtered_search_results()
        self._search_results.remove_all()
        self._search_rows.clear()
        for result in results:
            row = Gtk.ListBoxRow()
            row.set_name(result.slug.text)
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2)
            box.set_margin_top(8)
            box.set_margin_bottom(8)
            box.set_margin_start(8)
            box.set_margin_end(8)
            title = Gtk.Label(xalign=0, use_markup=True)
            title.set_markup(self._highlight(result.title, text))
            breadcrumb = Gtk.Label(
                xalign=0,
                label=self._breadcrumb_for_slug(result.slug),
            )
            breadcrumb.add_css_class("dim-label")
            breadcrumb.add_css_class("caption")
            snippet = Gtk.Label(xalign=0, use_markup=True, wrap=True)
            snippet.set_markup(
                self._highlight(" ".join(result.snippet.split()), text),
            )
            snippet.add_css_class("dim-label")
            box.append(title)
            box.append(breadcrumb)
            box.append(snippet)
            row.set_child(box)
            self._search_rows[result.slug.text] = result
            self._search_results.append(row)
        if results:
            self._search_page.set_visible_child_name("list")
        else:
            self._search_empty.set_title(f"No Results for \u201c{text}\u201d")
            self._search_page.set_visible_child_name("empty")
        self._content_stack.set_visible_child_name(_SEARCH)

    def _filtered_search_results(self) -> tuple[SearchResult, ...]:
        """Return the last results restricted to the selected category."""
        key = self._selected_search_category()
        if key is None or self._categories is None:
            return self._search_all_results
        return tuple(
            result
            for result in self._search_all_results
            if any(category.key == key for category in self._categories.for_page(result.slug))
        )

    def _selected_search_category(self) -> str | None:
        """Return the normalized key selected in the search filter."""
        filter_widget = getattr(self, "_search_category_filter", None)
        if filter_widget is None:
            return None
        selected = filter_widget.get_selected()
        if selected < 0 or selected >= len(self._search_category_keys):
            return None
        return self._search_category_keys[selected]

    def _refresh_search_categories(self) -> None:
        """Rebuild the filter choices while preserving the selected category."""
        filter_widget = getattr(self, "_search_category_filter", None)
        if filter_widget is None:
            return
        previous = self._selected_search_category()
        keys: list[str | None] = [None]
        names = ["All categories"]
        if self._categories is not None:
            for category in self._categories.categories:
                keys.append(category.key)
                names.append(category.name)
        self._search_category_keys = keys
        filter_widget.handler_block(self._search_filter_handler)
        filter_widget.set_model(Gtk.StringList.new(names))
        selected = keys.index(previous) if previous in keys else 0
        filter_widget.set_selected(selected)
        filter_widget.handler_unblock(self._search_filter_handler)
        self._search_filter_row.set_visible(len(keys) > 1)
        if self._content_stack.get_visible_child_name() == _SEARCH:
            self._render_search_results()

    def _on_search_category_changed(
        self,
        _dropdown: Gtk.DropDown,
        _parameter: object,
    ) -> None:
        """Re-render the last search for the selected category."""
        self._render_search_results()

    def _highlight(self, text: str, term: str) -> str:
        """Escape text and bold query words."""
        escaped = GLib.markup_escape_text(text)
        words: list[str] = sorted(
            set(_WORD_PATTERN.findall(term)),
            key=len,
            reverse=True,
        )
        for word in words:
            escaped = re.sub(
                re.escape(word),
                f"<b>{word}</b>",
                escaped,
                flags=re.IGNORECASE,
            )
        return escaped

    def _breadcrumb_for_slug(self, slug: object) -> str:
        """Return a display breadcrumb for a search result."""
        parent = getattr(slug, "parent", None)
        if parent is None:
            return self._vault.name if self._vault is not None else ""
        return str(parent.text).replace("/", " / ")

    def _on_search_activate(self, _entry: Gtk.SearchEntry) -> None:
        """Open the first result on Enter."""
        row = self._search_results.get_row_at_index(0)
        if row is not None:
            self._activate_search_row(row)

    def _on_search_row_activated(
        self,
        _list_box: Gtk.ListBox,
        row: Gtk.ListBoxRow,
    ) -> None:
        """Open the selected search result."""
        self._activate_search_row(row)

    def _activate_search_row(self, row: Gtk.ListBoxRow) -> None:
        """Open a result and close search."""
        result = self._search_rows.get(row.get_name())
        if result is None:
            return
        node = self._nodes_by_key.get(result.slug.text)
        if node is None:
            return
        self.close_search()
        self._navigate(node)

    def _restore_search_previous(self) -> None:
        """Restore the content shown before search."""
        if self._search_previous_state and self._search_previous_state != _SEARCH:
            self._content_stack.set_visible_child_name(self._search_previous_state)

    def _cancel_search_timeout(self) -> None:
        """Cancel a pending debounced search."""
        if self._search_timeout_id:
            GLib.source_remove(self._search_timeout_id)
            self._search_timeout_id = 0

    def _on_placeholder(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Reserve a menu action for a later change."""
        del action, parameter

    def _on_what_links_here(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Show the pages that link to the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.page is None or self._link_graph is None:
            return
        dialog = BacklinksDialog(
            node.name,
            self._link_graph.backlinks(node.page.slug),
            self._open_backlink_source,
            aliases=(self._navigation.aliases_for(node.page.slug) if self._navigation is not None else ()),
        )
        self._links_dialog = dialog
        dialog.present(self)

    def _open_backlink_source(self, source: Slug) -> None:
        """Open the page named by a backlink."""
        self.open_key(source.text)

    def _on_page_info(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Show a read-only summary of the current page."""
        del action, parameter
        node = self._current_node
        if node is None or node.page is None:
            return
        graph = self._link_graph
        dialog = PageInfoDialog(
            node.page,
            PageOutline.from_body(node.page.body, node.name),
            PageInfoDetails(
                modified=self._page_modified(node),
                inbound=graph.inbound_count(node.page.slug) if graph is not None else 0,
                outbound=graph.outbound_count(node.page.slug) if graph is not None else 0,
                warnings=(self._navigation.warnings_for(node.page.slug) if self._navigation is not None else ()),
            ),
            on_category=self._on_page_info_category,
        )
        self._page_info_dialog = dialog
        dialog.present(self)

    def _on_categories(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the category browser from the primary menu."""
        del action, parameter
        self._present_categories()

    def _on_page_info_category(self, name: str) -> None:
        """Open a category from a Page Information chip."""
        if self._page_info_dialog is not None:
            self._page_info_dialog.close()
        self._show_category(name)

    def _show_category(self, name: str) -> None:
        """Open the browser focused on one category."""
        if self._categories is None:
            return
        category = self._categories.get(name)
        if category is None:
            self._show_toast("Category not found")
            return
        self._present_categories(category.key)

    def _present_categories(self, initial: str | None = None) -> None:
        """Present a category browser snapshot."""
        if self._categories is None:
            return
        dialog = CategoryBrowserDialog(
            self._categories.categories,
            self._open_category_page,
            initial=initial,
        )
        self._categories_dialog = dialog
        dialog.present(self)

    def _open_category_page(self, slug: Slug) -> None:
        """Open a page selected in a category view."""
        self.open_key(slug.text)

    def _on_special_pages(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Special pages surface."""
        del action, parameter
        self._present_special_pages()

    def _present_special_pages(self) -> None:
        """Present a snapshot of the current discovery views."""
        snapshot = self._special_pages_snapshot()
        if snapshot is None:
            return
        dialog = SpecialPagesDialog(
            snapshot,
            self._open_special_page,
            self._show_category,
            refresh=self._refresh_special_pages,
            on_wanted=self._create_wanted_page,
        )
        self._special_pages_dialog = dialog
        dialog.present(self)

    def _special_pages_snapshot(self) -> SpecialPages | None:
        """Return a snapshot when both indexes are available."""
        if self._link_graph is None or self._categories is None:
            return None
        return SpecialPages(self._pages, self._link_graph, self._categories)

    def _refresh_special_pages(self) -> SpecialPages | None:
        """Return a fresh snapshot for an open dialog when indexes exist."""
        return self._special_pages_snapshot()

    def _open_special_page(self, slug: Slug) -> None:
        """Open a page selected in a discovery view."""
        self.open_key(slug.text)

    def _create_wanted_page(self, target: str) -> bool:
        """Create and open a page from a Wanted pages row."""
        return self._create_page_for_target(target, origin=self._current_node)

    def _on_random_page(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open a supported page chosen at random."""
        del action, parameter
        snapshot = self._special_pages_snapshot()
        if snapshot is None:
            return
        slug = snapshot.random_page()
        if slug is None:
            self._show_toast("No pages to choose from")
            return
        self.open_key(slug.text)

    def _page_modified(self, node: SidebarNode) -> datetime.datetime | None:
        """Return the filesystem modification time for a page node."""
        if self._vault is None:
            return None
        try:
            stat = (self._vault / f"{node.key}.md").stat()
        except OSError:
            return None
        return datetime.datetime.fromtimestamp(stat.st_mtime, tz=datetime.UTC)

    def _on_vault_settings(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the Wiki Folder Settings dialog."""
        del action, parameter
        self._vault_settings_dialog = self._build_vault_settings_dialog()
        self._vault_settings_dialog.present(self)

    def _build_vault_settings_dialog(self) -> Adw.PreferencesDialog:
        """Build the per-vault plugin settings dialog."""
        dialog = Adw.PreferencesDialog(title="Wiki Folder Settings")
        page = Adw.PreferencesPage()
        plugins_group = Adw.PreferencesGroup(title="Plugins")
        self._plugin_switch_rows = {}
        self._plugin_manifests = {}
        plugins = BuiltInPlugins.plugins()
        if plugins:
            for plugin in plugins:
                manifest = plugin.manifest
                row = Adw.SwitchRow(
                    title=manifest.name,
                    subtitle=self._plugin_subtitle(manifest),
                )
                row.set_active(not self._plugin_is_disabled(manifest.plugin_id))
                row.update_property([Gtk.AccessibleProperty.LABEL], [manifest.name])
                row.connect(
                    "notify::active",
                    self._on_plugin_toggled,
                    manifest.plugin_id,
                )
                plugins_group.add(row)
                self._plugin_switch_rows[manifest.plugin_id] = row
                self._plugin_manifests[manifest.plugin_id] = manifest
        else:
            plugins_group.add(
                Adw.ActionRow(
                    title="No built-in plugins",
                    subtitle="Built-in plugins will appear here as they are added.",
                ),
            )
        page.add(plugins_group)

        local_group = Adw.PreferencesGroup(
            title="Local Plugins",
            description=(
                "Installed once for your user. Each Wiki Folder enables them separately after reviewing their capabilities."
            ),
        )
        install = Gtk.Button(label="Install…")
        install.set_tooltip_text("Install a local plugin folder")
        install.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Install Local Plugin"],
        )
        install.connect("clicked", self._on_install_local_plugin)
        local_group.set_header_suffix(install)
        self._local_group = local_group
        self._rebuild_local_rows()
        page.add(local_group)

        diagnostics_group = Adw.PreferencesGroup(title="Diagnostics")
        self._plugin_diagnostics_row = Adw.ActionRow(
            title="Plugin Errors",
            subtitle=self._plugin_diagnostics_summary(),
        )
        show = Gtk.Button(label="Show")
        show.connect("clicked", self._on_show_plugin_diagnostics)
        self._plugin_diagnostics_row.add_suffix(show)
        self._plugin_diagnostics_button = show
        diagnostics_group.add(self._plugin_diagnostics_row)
        page.add(diagnostics_group)
        dialog.add(page)
        return dialog

    def _rebuild_local_rows(self) -> None:
        """Rebuild the local plugin switches from the current records."""
        group = self._local_group
        if group is None:
            return
        for row in self._local_switch_rows.values():
            group.remove(row)
        if self._local_empty_row is not None:
            group.remove(self._local_empty_row)
            self._local_empty_row = None
        self._local_switch_rows = {}
        for record in self._local_records:
            row = self._local_row(record)
            self._local_switch_rows[record.plugin_id] = row
            group.add(row)
        if not self._local_records:
            self._local_empty_row = Adw.ActionRow(
                title="No local plugins",
                subtitle="Use Install… to add a plugin folder for this user.",
            )
            group.add(self._local_empty_row)

    def _local_row(self, record: LocalPluginRecord) -> Adw.SwitchRow:
        """Return one local plugin switch row."""
        title = record.manifest.name if record.manifest is not None else record.directory.name
        row = Adw.SwitchRow(title=title, subtitle=self._local_subtitle(record))
        row.set_active(self._local_is_enabled(record.plugin_id))
        row.set_sensitive(record.valid)
        row.update_property([Gtk.AccessibleProperty.LABEL], [title])
        row.connect("notify::active", self._on_local_plugin_toggled, record.plugin_id)
        remove = Gtk.Button(icon_name="user-trash-symbolic")
        remove.set_tooltip_text("Remove Local Plugin")
        remove.update_property(
            [Gtk.AccessibleProperty.LABEL],
            [f"Remove {title}"],
        )
        remove.connect("clicked", self._on_remove_local_plugin, record.plugin_id)
        row.add_suffix(remove)
        return row

    def _local_subtitle(self, record: LocalPluginRecord) -> str:
        """Return identity, state, capabilities, and the first problem."""
        source = self._local_loaded.get(record.plugin_id, record)
        manifest = record.manifest
        if manifest is None:
            state = "Unavailable"
            identity = f"Version unknown · API unknown · {state}"
            capabilities = "None"
        else:
            state = "On" if self._local_is_enabled(record.plugin_id) else "Off"
            identity = f"Version {manifest.version} · API {manifest.api_version} · {state}"
            capabilities = ", ".join(sorted(manifest.capabilities)) or "None"
        subtitle = f"{identity} · Capabilities: {capabilities}"
        if source.problems:
            subtitle += " · " + source.problems[0]
        return subtitle

    def _local_is_enabled(self, plugin_id: str) -> bool:
        """Return whether the vault explicitly enables a local plugin."""
        if self._vault_settings is None:
            return False
        return (
            plugin_id in self._vault_settings.enabled_plugins and plugin_id not in self._vault_settings.disabled_plugins
        )

    def _local_record(self, plugin_id: str) -> LocalPluginRecord | None:
        """Return the discovered record for one local plugin."""
        return next(
            (record for record in self._local_records if record.plugin_id == plugin_id),
            None,
        )

    def _on_local_plugin_toggled(
        self,
        row: Adw.SwitchRow,
        _parameter: object,
        plugin_id: str,
    ) -> None:
        """Enable only after consent, or persist a disable immediately."""
        if row.get_active() == self._local_is_enabled(plugin_id):
            return
        if not row.get_active():
            self._set_local_enabled(plugin_id, active=False)
            self._update_local_row(plugin_id)
            return
        record = self._local_record(plugin_id)
        if record is None or not record.valid:
            row.set_active(False)
            return
        self._present_plugin_consent(record, row)

    def _present_plugin_consent(
        self,
        record: LocalPluginRecord,
        row: Adw.SwitchRow,
    ) -> None:
        """Ask for explicit consent before enabling a local plugin."""
        manifest = record.manifest
        if manifest is None:
            row.set_active(False)
            return
        capabilities = ", ".join(sorted(manifest.capabilities)) or "None"
        body = (
            f"Name: {manifest.name}\n"
            f"Author: {manifest.author}\n"
            f"Version: {manifest.version}\n"
            f"API: {manifest.api_version}\n"
            f"Capabilities: {capabilities}\n\n"
            "This plugin runs in-process with Cartapacio and has the same "
            "privileges as the application. Only enable plugins you trust. "
            "Process sandboxing is planned for a future version."
        )
        dialog = Adw.AlertDialog(heading=f"Enable {manifest.name}?", body=body)
        dialog.add_response("cancel", "Cancel")
        dialog.add_response("enable", "Enable")
        dialog.set_response_appearance("enable", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_close_response("cancel")
        dialog.connect("response", self._on_consent_response, row, manifest.plugin_id)
        self._plugin_consent_dialog = dialog
        dialog.present(self)

    def _on_consent_response(
        self,
        dialog: Adw.AlertDialog,
        response: str,
        row: Adw.SwitchRow,
        plugin_id: str,
    ) -> None:
        """Apply or reject the local plugin consent choice."""
        del dialog
        if response == "enable":
            self._set_local_enabled(plugin_id, active=True)
            self._update_local_row(plugin_id)
            return
        row.set_active(self._local_is_enabled(plugin_id))

    def _set_local_enabled(self, plugin_id: str, *, active: bool) -> None:
        """Persist one local plugin choice for the current vault."""
        if self._vault is None:
            return
        settings = self._vault_settings if self._vault_settings is not None else VaultSettings()
        enabled = set(settings.enabled_plugins)
        disabled = set(settings.disabled_plugins)
        if active:
            enabled.add(plugin_id)
            if plugin_id in disabled:
                disabled.discard(plugin_id)
                VaultSettingsFile.for_vault(self._vault).write_disabled_plugins(frozenset(disabled))
        else:
            enabled.discard(plugin_id)
        VaultSettingsFile.for_vault(self._vault).write_enabled_plugins(frozenset(enabled))
        self._vault_settings = settings.with_disabled_plugins(
            frozenset(disabled),
        ).with_enabled_plugins(frozenset(enabled))
        self._apply_plugin_selection()
        self._update_plugin_diagnostics_row()
        self._render_current_preview()

    def _update_local_row(self, plugin_id: str) -> None:
        """Refresh one local row's subtitle and switch state."""
        row = self._local_switch_rows.get(plugin_id)
        record = self._local_record(plugin_id)
        if row is None or record is None:
            return
        row.set_active(self._local_is_enabled(plugin_id))
        row.set_subtitle(self._local_subtitle(record))

    def _on_install_local_plugin(self, _button: Gtk.Button) -> None:
        """Choose a plugin folder to install for this user."""
        dialog = Gtk.FileDialog(title="Install Local Plugin")
        self._install_dialog = dialog
        dialog.select_folder(self, None, self._on_install_folder_selected)

    def _on_install_folder_selected(
        self,
        dialog: Gtk.FileDialog,
        result: Gio.AsyncResult,
    ) -> None:
        """Install the selected plugin folder."""
        try:
            folder = dialog.select_folder_finish(result)
        except GLib.Error:
            return
        path = folder.get_path()
        if path is None:
            return
        try:
            self.install_local_plugin(pathlib.Path(path))
        except (OSError, ValueError) as error:
            self._show_toast(f"Could not install plugin: {error}")

    def install_local_plugin(self, source: pathlib.Path) -> LocalPluginRecord:
        """Install a local plugin directory and refresh the surface."""
        record = self._local_plugins.install(source)
        self._refresh_local_plugins()
        installed = self._local_record(record.plugin_id)
        return installed if installed is not None else record

    def _on_remove_local_plugin(
        self,
        _button: Gtk.Button,
        plugin_id: str,
    ) -> None:
        """Ask before removing a local plugin."""
        record = self._local_record(plugin_id)
        name = record.manifest.name if record is not None and record.manifest is not None else plugin_id
        dialog = Adw.AlertDialog(
            heading="Remove Local Plugin?",
            body=f"{name} will be deleted from the per-user plugin folder.",
        )
        dialog.add_response("cancel", "Cancel")
        dialog.add_response("remove", "Remove")
        dialog.set_response_appearance("remove", Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_close_response("cancel")
        dialog.connect("response", self._on_remove_response, plugin_id)
        self._plugin_remove_dialog = dialog
        dialog.present(self)

    def _on_remove_response(
        self,
        dialog: Adw.AlertDialog,
        response: str,
        plugin_id: str,
    ) -> None:
        """Remove the plugin after confirmation."""
        del dialog
        if response != "remove":
            return
        try:
            self.remove_local_plugin(plugin_id)
        except (OSError, ValueError) as error:
            self._show_toast(f"Could not remove plugin: {error}")

    def remove_local_plugin(self, plugin_id: str) -> None:
        """Disable, delete, and refresh one local plugin."""
        if self._vault_settings is not None and plugin_id in self._vault_settings.enabled_plugins:
            self._set_local_enabled(plugin_id, active=False)
        self._local_plugins.remove(plugin_id)
        self._refresh_local_plugins()

    def _refresh_local_plugins(self) -> None:
        """Rediscover, rebuild the host, and refresh the settings rows."""
        self._local_records = self._local_plugins.discover()
        self._local_loaded = {}
        self._apply_plugin_selection()
        self._rebuild_local_rows()
        self._update_plugin_diagnostics_row()
        self._render_current_preview()

    def _on_plugin_toggled(
        self,
        row: Adw.SwitchRow,
        _parameter: object,
        plugin_id: str,
    ) -> None:
        """Persist one plugin switch and refresh the preview."""
        if self._vault is None:
            return
        current = self._vault_settings.disabled_plugins if self._vault_settings is not None else frozenset()
        disabled = set(current)
        if row.get_active():
            disabled.discard(plugin_id)
        else:
            disabled.add(plugin_id)
        frozen = frozenset(disabled)
        VaultSettingsFile.for_vault(self._vault).write_disabled_plugins(frozen)
        settings = self._vault_settings if self._vault_settings is not None else VaultSettings()
        self._vault_settings = settings.with_disabled_plugins(frozen)
        manifest = self._plugin_manifests.get(plugin_id)
        if manifest is not None:
            row.set_subtitle(self._plugin_subtitle(manifest))
        self._apply_plugin_selection()
        self._render_current_preview()
        self._update_plugin_diagnostics_row()

    def _on_show_plugin_diagnostics(
        self,
        _button: Gtk.Button,
    ) -> None:
        """Show the current plugin diagnostics in a dialog."""
        diagnostics = self._preview_view.plugin_host.diagnostics
        if diagnostics:
            body = "\n".join(
                f"{diagnostic.level.value.upper()}: {diagnostic.plugin_id}: {diagnostic.message}"
                for diagnostic in diagnostics
            )
        else:
            body = "No plugin errors were reported."
        dialog = Adw.AlertDialog(heading="Plugin Errors", body=body)
        dialog.add_response("close", "Close")
        dialog.set_close_response("close")
        self._plugin_diagnostics_dialog = dialog
        dialog.present(self)

    def _on_preferences(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the preferences dialog."""
        del action, parameter
        self._preferences_dialog = self._build_preferences_dialog()
        self._preferences_dialog.present(self)

    def _build_preferences_dialog(self) -> Adw.PreferencesDialog:
        """Build the preferences dialog for the current state."""
        dialog = Adw.PreferencesDialog(title="Preferences")
        page = Adw.PreferencesPage()
        appearance_group = Adw.PreferencesGroup(title="Appearance")
        self._appearance_combo = Adw.ComboRow(title="Colour Scheme")
        self._appearance_combo.set_model(
            Gtk.StringList.new(["Follow System", "Light", "Dark"]),
        )
        self._appearance_combo.set_selected(
            _APPEARANCES.index(self._settings.appearance),
        )
        self._appearance_combo.connect(
            "notify::selected",
            self._on_appearance_selected,
        )
        appearance_group.add(self._appearance_combo)
        page.add(appearance_group)

        wiki_group = Adw.PreferencesGroup(title="Wiki Folder")
        self._wiki_path_row = Adw.ActionRow(
            title="Current Folder",
            subtitle=(str(self._vault) if self._vault is not None else "No Wiki Folder"),
        )
        change = Gtk.Button(label="Change Folder…")
        change.set_action_name("win.open-folder")
        self._wiki_path_row.add_suffix(change)
        wiki_group.add(self._wiki_path_row)
        self._invalid_row = Adw.ActionRow(
            title="Invalid Files",
            subtitle=self._invalid_summary(),
        )
        review = Gtk.Button(label="Review")
        review.set_sensitive(bool(self._invalid_items()))
        review.connect("clicked", self._on_review_invalid)
        self._invalid_row.add_suffix(review)
        wiki_group.add(self._invalid_row)
        page.add(wiki_group)
        dialog.add(page)
        return dialog

    def _on_appearance_selected(
        self,
        combo: Adw.ComboRow,
        _parameter: object,
    ) -> None:
        """Apply and persist the selected colour scheme."""
        index = combo.get_selected()
        if 0 <= index < len(_APPEARANCES):
            preference = _APPEARANCES[index]
            self._settings.appearance = preference
            self._apply_effective_appearance()

    def _collect_invalid_entries(self, tree: VaultTree) -> list[tuple[str, str]]:
        """Return invalid paths with human-readable reasons."""
        entries = [
            (
                item.path.as_posix(),
                _INVALID_REASONS.get(str(item.problem), str(item.problem)),
            )
            for item in tree.ignored
        ]
        entries.extend(
            (
                " / ".join(slug.text for slug in collision.slugs),
                "Case-insensitive page name collision",
            )
            for collision in tree.collisions
        )
        return entries

    def _update_invalid_banner(self) -> None:
        """Show the invalid-file banner with the current count."""
        count = len(self._invalid_entries)
        if count == 0:
            self._invalid_banner.set_revealed(False)
            return
        title = "1 File Is Not a Valid Page" if count == 1 else f"{count} Files Are Not Valid Pages"
        self._invalid_banner.set_title(title)
        self._invalid_banner.set_revealed(True)

    def review_invalid_files(self) -> None:
        """List invalid files and reasons, with a copy action."""
        if not self._invalid_entries:
            self._show_toast("No invalid files")
            return
        body = "\n".join(f"{path}\n    {reason}" for path, reason in self._invalid_entries[:50])
        dialog = Adw.AlertDialog(heading="Invalid Files", body=body)
        dialog.add_response("close", "Close")
        dialog.add_response("copy", "Copy Paths")
        dialog.set_close_response("close")
        dialog.connect("response", self._on_invalid_response)
        self._invalid_dialog = dialog
        dialog.present(self)

    def _on_invalid_response(
        self,
        _dialog: Adw.AlertDialog,
        response: str,
    ) -> None:
        """Copy the invalid paths when requested."""
        if response != "copy":
            return
        text = "\n".join(path for path, _reason in self._invalid_entries)
        provider = Gdk.ContentProvider.new_for_bytes(
            "text/plain",
            GLib.Bytes.new(text.encode("utf-8")),
        )
        clipboard = Gdk.Display.get_default()
        if clipboard is not None:
            clipboard.get_clipboard().set_content(provider)
        self._show_toast("Copied paths")

    def _invalid_items(self) -> list[str]:
        """Return ignored and colliding paths."""
        return [*self._ignored_paths, *self._collision_paths]

    def _invalid_summary(self) -> str:
        """Return a short description of invalid files."""
        count = len(self._invalid_entries)
        if count == 0:
            return "No invalid files"
        return f"{count} ignored or colliding file(s)"

    def _on_review_invalid(self, _button: Gtk.Button) -> None:
        """Show the invalid-file report."""
        items = self._invalid_items()
        if not items:
            self._show_toast("No invalid files")
            return
        dialog = Adw.AlertDialog(
            heading="Invalid Files",
            body="\n".join(items[:20]),
        )
        dialog.add_response("close", "Close")
        dialog.present(self)

    def _on_about(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the About dialog."""
        del action, parameter
        if self._about_dialog is None:
            self._about_dialog = Adw.AboutDialog(
                application_name="Cartapacio",
                application_icon=__about__.APPLICATION_ID,
                version=__about__.__version__,
                developers=["Mario Abarca"],
                copyright="© 2026 Mario Abarca",
                license_type=Gtk.License.MIT_X11,
                website="https://github.com/knkillname/cartapacio",
                issue_url="https://github.com/knkillname/cartapacio/issues",
                comments="Browse and edit a local Markdown wiki",
            )
        self._about_dialog.present(self)

    def _on_shortcuts(
        self,
        action: Gio.SimpleAction,
        parameter: object,
    ) -> None:
        """Open the keyboard shortcuts dialog."""
        del action, parameter
        if self._shortcuts_dialog is None:
            self._shortcuts_dialog = self._build_shortcuts_dialog()
        self._shortcuts_dialog.present(self)

    def _build_shortcuts_dialog(self) -> Adw.ShortcutsDialog:
        """Build the categorized keyboard shortcut list."""
        dialog = Adw.ShortcutsDialog()
        sections = (
            (
                "General",
                (
                    ("Preferences", "<Control>comma"),
                    ("Keyboard Shortcuts", "<Control>question"),
                    ("Quit", "<Control>q"),
                ),
            ),
            (
                "Navigation",
                (
                    ("Back", "<Alt>Left"),
                    ("Forward", "<Alt>Right"),
                    ("Parent", "<Alt>Up"),
                    ("Toggle Sidebar", "F9"),
                    ("Special Pages", "<Control><Shift>p"),
                    ("Random Page", "<Control><Shift>r"),
                ),
            ),
            (
                "Page",
                (
                    ("New Page", "<Control>n"),
                    ("New Child Page", "<Control><Shift>n"),
                    ("Rename Page", "F2"),
                    ("Move Page", "<Control><Shift>m"),
                    ("Add Attachment", "<Control><Shift>a"),
                ),
            ),
            (
                "Editing",
                (
                    ("Bold", "<Control>b"),
                    ("Italic", "<Control>i"),
                    ("Undo", "<Control>z"),
                    ("Redo", "<Control><Shift>z"),
                ),
            ),
            ("Search", (("Search", "<Control>f"),)),
        )
        self._shortcuts_items = []
        for title, entries in sections:
            section = Adw.ShortcutsSection(title=title)
            for label, accelerator in entries:
                item = Adw.ShortcutsItem.new(label, accelerator)
                self._shortcuts_items.append(item)
                section.add(item)
            dialog.add(section)
        return dialog

    def _on_folder_selected(
        self,
        dialog: Gtk.FileDialog,
        result: Gio.AsyncResult,
    ) -> None:
        """Load the selected folder when the dialog succeeds."""
        try:
            folder = dialog.select_folder_finish(result)
        except GLib.Error:
            return
        path = folder.get_path()
        if path is not None:
            self.set_vault(pathlib.Path(path))

    def try_close(self) -> bool:
        """Return whether the window may close without losing content."""
        return not self._on_close_request(self)

    def _on_destroy(self, _widget: Gtk.Widget) -> None:
        """Cancel pending work and global signals before destruction."""
        if self._save_retry_id:
            GLib.source_remove(self._save_retry_id)
            self._save_retry_id = 0
        self._autosave.cancel()
        self._cancel_search_timeout()
        if self._watcher is not None:
            self._watcher.stop()
            self._watcher = None
        if self._style_manager_handler:
            self._style_manager.disconnect(self._style_manager_handler)
            self._style_manager_handler = 0
        if self._gtk_settings_handler:
            gtk_settings = Gtk.Settings.get_default()
            if gtk_settings is not None:
                gtk_settings.disconnect(self._gtk_settings_handler)
            self._gtk_settings_handler = 0

    def _on_close_request(self, window: Adw.ApplicationWindow) -> bool:
        """Flush pending edits, store geometry, and allow the close."""
        del window
        self._close_context_menus()
        if self._watcher is not None:
            self._watcher.stop()
            self._watcher = None
        if not self._flush_autosave():
            self._banner.set_revealed(True)
            return True
        maximized = self.is_maximized()
        width, height = self.get_default_size()
        if not maximized:
            current_width, current_height = self.get_width(), self.get_height()
            if current_width > 0 and current_height > 0:
                width, height = current_width, current_height
        self._settings.set_window_state(width, height, maximized=maximized)
        return False
