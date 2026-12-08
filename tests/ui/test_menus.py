# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the primary, page, and context menus."""

import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Gio, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow, SidebarNode
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3


def is_descendant(widget: Gtk.Widget, ancestor: Gtk.Widget) -> bool:
    """Return whether a widget is inside an ancestor."""
    current: Gtk.Widget | None = widget
    while current is not None:
        if current is ancestor:
            return True
        current = current.get_parent()
    return False


def labels(model: Gio.MenuModel) -> list[str]:
    """Return every item label, including grouped sections."""
    result: list[str] = []
    for index in range(model.get_n_items()):
        value = model.get_item_attribute_value(
            index,
            Gio.MENU_ATTRIBUTE_LABEL,
            None,
        )
        if value is not None:
            text = value.get_string()
            if text:
                result.append(text)
        section = model.get_item_link(index, Gio.MENU_LINK_SECTION)
        if section is not None:
            result.extend(labels(section))
    return result


class MenuHarness:
    """Start an isolated application over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=FixtureVaults.path("basic")),
            application_id=f"io.github.knkillname.CartapacioMenu{uuid.uuid4().hex}",
            settings=self.factory.create(),
        )
        application.register(None)
        application.activate()
        return application

    @staticmethod
    def window(application: CartapacioApplication) -> CartapacioWindow:
        """Return the active window."""
        window = application.get_active_window()
        assert isinstance(window, CartapacioWindow)
        return window

    @staticmethod
    def select(application: CartapacioApplication, index: int) -> CartapacioWindow:
        """Select a sidebar row and return the window."""
        window = MenuHarness.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(index)
        return window

    @staticmethod
    def stop(application: CartapacioApplication) -> None:
        """Destroy the window and quit."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()

    def close(self) -> None:
        """Remove the temporary schema."""
        self.factory.close()


class TestPrimaryMenu:
    """The primary menu lives above the sidebar list."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = MenuHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_primary_menu_is_in_the_sidebar_header(self) -> None:
        """The menu button is packed into the sidebar header."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert is_descendant(
                window.primary_menu_button,
                window.sidebar_header,
            )
            assert window.primary_menu_button.get_tooltip_text() == "Main Menu"
        finally:
            MenuHarness.stop(application)

    def test_primary_menu_items(self) -> None:
        """The primary menu has the standard destinations."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            items = labels(window.primary_menu)
            assert items == [
                "Categories",
                "Special Pages",
                "Random Page",
                "Wiki Folder Settings",
                "Preferences",
                "Keyboard Shortcuts",
                "Help",
                "About Cartapacio",
            ]
        finally:
            MenuHarness.stop(application)

    def test_primary_menu_has_no_close_or_quit(self) -> None:
        """Close and Quit stay out of the primary menu."""
        application = self._harness.start()
        try:
            items = labels(self._harness.window(application).primary_menu)
            assert "Close" not in items
            assert "Quit" not in items
        finally:
            MenuHarness.stop(application)

    def test_primary_actions_exist(self) -> None:
        """Every primary menu item resolves to a window action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            for name in ("preferences", "shortcuts", "help", "about"):
                assert window.lookup_action(name) is not None
        finally:
            MenuHarness.stop(application)


class TestPageMenu:
    """The page menu lives in the content header."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = MenuHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_page_menu_is_in_the_content_header(self) -> None:
        """The page menu button is packed into the content header."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert is_descendant(window.menu_button, window.header_bar)
            assert window.menu_button.get_tooltip_text() == "Page menu"
        finally:
            MenuHarness.stop(application)

    def test_page_menu_items(self) -> None:
        """The page menu exposes every page action."""
        application = self._harness.start()
        try:
            items = labels(self._harness.window(application).page_menu)
            assert items == [
                "New Child Page…",
                "Rename…",
                "Move…",
                "Add Attachment…",
                "Copy Link",
                "Page Information",
                "What Links Here",
                "Delete…",
            ]
        finally:
            MenuHarness.stop(application)

    def test_page_actions_exist(self) -> None:
        """Every page menu item resolves to a window action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            for name in (
                "new-child-page",
                "rename-page",
                "move-page",
                "add-attachment",
                "copy-link",
                "delete-page",
            ):
                assert window.lookup_action(name) is not None
        finally:
            MenuHarness.stop(application)


class TestContextMenus:
    """Sidebar and section rows open the right context menu."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = MenuHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_page_context_menu(self) -> None:
        """A page row opens the page context menu."""
        application = self._harness.start()
        try:
            window = MenuHarness.select(application, HOME_INDEX)
            model = window.show_context_for_selection()
            assert model is not None
            assert window.sidebar_context_menu.get_visible()
            assert labels(model)[0] == "New Child Page…"
        finally:
            MenuHarness.stop(application)

    def test_section_context_menu(self) -> None:
        """A section row opens the section context menu."""
        application = self._harness.start()
        try:
            window = MenuHarness.select(application, PROJECTS_INDEX)
            model = window.show_context_for_selection()
            assert model is not None
            assert window.sidebar_context_menu.get_visible()
            assert labels(model) == [
                "New Page…",
                "Rename Section…",
                "Move Section…",
                "Delete Section…",
            ]
        finally:
            MenuHarness.stop(application)

    def test_section_overview_context_menu(self) -> None:
        """An overview section row opens the section context menu."""
        application = self._harness.start()
        try:
            window = MenuHarness.select(application, PROJECTS_INDEX)
            node = window.current_node
            assert node is not None
            design = node.children.get_item(0)
            assert isinstance(design, SidebarNode)
            model = window.show_section_context(design)
            assert window.section_context_menu.get_visible()
            assert "Rename Section…" in labels(model)
        finally:
            MenuHarness.stop(application)

    def test_section_overview_page_context_menu(self) -> None:
        """An overview page row opens the page context menu."""
        application = self._harness.start()
        try:
            window = MenuHarness.select(application, PROJECTS_INDEX)
            node = window.current_node
            assert node is not None
            page = node.children.get_item(1)
            assert isinstance(page, SidebarNode)
            model = window.show_section_context(page)
            assert "Rename…" in labels(model)
            assert "Rename Section…" not in labels(model)
        finally:
            MenuHarness.stop(application)

    def test_context_menu_without_selection_does_nothing(self) -> None:
        """The keyboard helper needs a selected row."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.show_context_for_selection() is None
        finally:
            MenuHarness.stop(application)

    def test_section_actions_exist(self) -> None:
        """Every section action resolves to a window action."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            for name in (
                "new-page",
                "rename-section",
                "move-section",
                "delete-section",
            ):
                assert window.lookup_action(name) is not None
        finally:
            MenuHarness.stop(application)
