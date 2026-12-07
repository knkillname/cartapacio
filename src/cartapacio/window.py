# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Primary Cartapacio window with an adaptive two-pane shell."""

from __future__ import annotations

import pathlib

from gi.repository import GLib

from cartapacio.bindings import Adw, Gio, Gtk
from cartapacio.settings import CartapacioSettings  # noqa: TC001

_WELCOME = "welcome"
_NO_SELECTION = "no-selection"
_SECTION = "section"
_PAGE = "page"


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

        self._install_actions()
        self.connect("close-request", self._on_close_request)
        self._show_welcome()
        if vault is not None:
            self.set_vault(vault)

    def _build_sidebar(self) -> Adw.NavigationPage:
        """Build the sidebar header and placeholder content."""
        self._sidebar_title = Adw.WindowTitle(title="Cartapacio")
        self._sidebar_header = Adw.HeaderBar()
        self._sidebar_header.set_title_widget(self._sidebar_title)
        self._sidebar_label = Gtk.Label(label="No Wiki Folder")
        self._sidebar_label.add_css_class("dim-label")
        self._sidebar_label.set_wrap(True)
        self._sidebar_label.set_margin_top(24)
        self._sidebar_label.set_margin_start(12)
        self._sidebar_label.set_margin_end(12)
        sidebar_content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        sidebar_content.append(self._sidebar_label)
        sidebar_toolbar = Adw.ToolbarView()
        sidebar_toolbar.add_top_bar(self._sidebar_header)
        sidebar_toolbar.set_content(sidebar_content)
        return Adw.NavigationPage(child=sidebar_toolbar, title="Sidebar")

    def _build_content(self) -> Adw.NavigationPage:
        """Build the content header and placeholder stack."""
        self._content_title = Adw.WindowTitle(title="Cartapacio")
        self._content_header = Adw.HeaderBar()
        self._content_header.set_title_widget(self._content_title)
        self._sidebar_toggle = Gtk.Button(icon_name="sidebar-show-symbolic")
        self._sidebar_toggle.set_tooltip_text("Show sidebar")
        self._sidebar_toggle.update_property(
            [Gtk.AccessibleProperty.LABEL],
            ["Show sidebar"],
        )
        self._content_header.pack_start(self._sidebar_toggle)

        self._content_stack = Gtk.Stack()
        self._welcome_page = self._build_welcome_page()
        self._no_selection_page = self._build_placeholder(
            icon_name="page-symbolic",
            title="No Page Selected",
            description="Choose a page from the sidebar.",
        )
        self._section_page = self._build_placeholder(
            icon_name="folder-symbolic",
            title="Section",
            description="Choose a page from this section.",
        )
        self._page_page = self._build_placeholder(
            icon_name="text-x-generic-symbolic",
            title="Page",
            description="Page content arrives in a later change.",
        )
        self._content_stack.add_named(self._welcome_page, _WELCOME)
        self._content_stack.add_named(self._no_selection_page, _NO_SELECTION)
        self._content_stack.add_named(self._section_page, _SECTION)
        self._content_stack.add_named(self._page_page, _PAGE)
        content_toolbar = Adw.ToolbarView()
        content_toolbar.add_top_bar(self._content_header)
        content_toolbar.set_content(self._content_stack)
        return Adw.NavigationPage(child=content_toolbar, title="Content")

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
    def section_page(self) -> Adw.StatusPage:
        """Return the section placeholder."""
        return self._section_page

    @property
    def page_page(self) -> Adw.StatusPage:
        """Return the page placeholder."""
        return self._page_page

    @property
    def sidebar_toggle(self) -> Gtk.Button:
        """Return the sidebar visibility button."""
        return self._sidebar_toggle

    @property
    def vault(self) -> pathlib.Path | None:
        """Return the loaded vault root, if any."""
        return self._vault

    def set_vault(self, vault: pathlib.Path) -> bool:
        """Load a real Wiki Folder or keep the welcome page."""
        if not vault.is_dir():
            return False
        self._vault = vault.resolve()
        self._sidebar_label.set_label(f"Wiki Folder\n{self._vault.name}")
        self._content_title.set_title("No Page Selected")
        self._content_stack.set_visible_child_name(_NO_SELECTION)
        return True

    def show_section_placeholder(self) -> None:
        """Show the section content placeholder."""
        self._content_title.set_title("Section")
        self._content_stack.set_visible_child_name(_SECTION)

    def show_page_placeholder(self) -> None:
        """Show the page content placeholder."""
        self._content_title.set_title("Page")
        self._content_stack.set_visible_child_name(_PAGE)

    def _show_welcome(self) -> None:
        """Show the no-vault welcome state."""
        self._content_title.set_title("Cartapacio")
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
        close_action = Gio.SimpleAction.new("close", None)
        close_action.connect("activate", self._on_close)
        self.add_action(close_action)
        toggle_action = Gio.SimpleAction.new("toggle-sidebar", None)
        toggle_action.connect("activate", self._on_toggle_sidebar)
        self.add_action(toggle_action)
        open_action = Gio.SimpleAction.new("open-folder", None)
        open_action.connect("activate", self._on_open_folder)
        self.add_action(open_action)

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

    def _on_close_request(self, window: Adw.ApplicationWindow) -> bool:
        """Store the window geometry and allow the close to proceed."""
        del window
        maximized = self.is_maximized()
        width, height = self.get_default_size()
        if not maximized:
            current_width, current_height = self.get_width(), self.get_height()
            if current_width > 0 and current_height > 0:
                width, height = current_width, current_height
        self._settings.set_window_state(width, height, maximized=maximized)
        return False
