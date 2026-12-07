# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the content header, navigation history, and shortcuts."""

import pathlib
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui


class HeaderHarness:
    """Start isolated applications over the basic fixture vault."""

    def __init__(self) -> None:
        """Create isolated settings."""
        self.factory = MemorySettingsFactory()

    def start(
        self,
        vault: pathlib.Path | None = None,
    ) -> CartapacioApplication:
        """Register and activate an application."""
        return self._start(CommandOptions(vault=vault or FixtureVaults.path("basic")))

    def start_without_vault(self) -> CartapacioApplication:
        """Register and activate an application with no Wiki Folder."""
        return self._start(CommandOptions(vault=None))

    def _start(self, options: CommandOptions) -> CartapacioApplication:
        """Register and activate an application with the given options."""
        application = CartapacioApplication(
            options,
            application_id=f"io.github.knkillname.CartapacioHeader{uuid.uuid4().hex}",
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
    def stop(application: CartapacioApplication) -> None:
        """Destroy the window and quit."""
        window = application.get_active_window()
        if window is not None:
            window.destroy()
        application.quit()

    def close(self) -> None:
        """Remove the temporary schema."""
        self.factory.close()


class HeaderAssertions:
    """Shared helpers for selecting rows in the header tests."""

    @staticmethod
    def select(application: CartapacioApplication, index: int) -> CartapacioWindow:
        """Select a sidebar row and return the window."""
        window = HeaderHarness.window(application)
        selection = window.sidebar_list.get_model()
        assert isinstance(selection, Gtk.SingleSelection)
        selection.set_selected(index)
        return window

    @staticmethod
    def select_page(application: CartapacioApplication) -> CartapacioWindow:
        """Select the Home page row."""
        return HeaderAssertions.select(application, 3)

    @staticmethod
    def select_section(application: CartapacioApplication) -> CartapacioWindow:
        """Select the Projects section row."""
        return HeaderAssertions.select(application, 0)


class TestHeaderControls:
    """The content header exposes the documented controls."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = HeaderHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_header_controls_exist(self) -> None:
        """Back, forward, edit, search, and menu controls are present."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert isinstance(window.header_bar, Adw.HeaderBar)
            assert isinstance(window.back_button, Gtk.Button)
            assert isinstance(window.forward_button, Gtk.Button)
            assert isinstance(window.edit_toggle, Gtk.ToggleButton)
            assert isinstance(window.search_button, Gtk.Button)
            assert isinstance(window.menu_button, Gtk.MenuButton)
        finally:
            self._harness.stop(application)

    @pytest.mark.parametrize("attribute", ["back_button", "forward_button", "search_button"])
    def test_icon_buttons_have_tooltips_and_labels(self, attribute: str) -> None:
        """Every icon button carries a tooltip and an accessible name."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            button = getattr(window, attribute)
            assert isinstance(button, Gtk.Button)
            assert button.get_tooltip_text()
            assert button.get_accessible_role() is not None
        finally:
            self._harness.stop(application)

    def test_edit_toggle_tooltip_and_menu_label(self) -> None:
        """The edit toggle and menu button are labelled."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.edit_toggle.get_tooltip_text() == "Edit"
            assert window.menu_button.get_tooltip_text() == "Page menu"
        finally:
            self._harness.stop(application)

    def test_page_menu_actions_exist(self) -> None:
        """The page menu references the New Page and parent actions."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.lookup_action("new-page") is not None
            assert window.lookup_action("go-parent") is not None
            assert window.lookup_action("go-back") is not None
            assert window.lookup_action("go-forward") is not None
            assert window.lookup_action("search") is not None
        finally:
            self._harness.stop(application)

    def test_standard_shortcuts_are_registered(self) -> None:
        """Alt+Left, Alt+Right, and Alt+Up are bound."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.go-back") == ["<Alt>Left"]
            assert application.get_accels_for_action("win.go-forward") == ["<Alt>Right"]
            assert application.get_accels_for_action("win.go-parent") == ["<Alt>Up"]
            assert application.get_accels_for_action("win.toggle-sidebar") == ["F9"]
        finally:
            self._harness.stop(application)


class TestHistory:
    """Page history enables and disables navigation predictably."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = HeaderHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_history_starts_disabled(self) -> None:
        """Back and forward are insensitive before a selection."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert not window.back_button.get_sensitive()
            assert not window.forward_button.get_sensitive()
        finally:
            self._harness.stop(application)

    def test_back_and_forward_walk_history(self) -> None:
        """Back returns to the previous view and forward re-applies it."""
        application = self._harness.start()
        try:
            window = HeaderAssertions.select_section(application)
            assert window.content_stack.get_visible_child_name() == "section"
            assert not window.back_button.get_sensitive()

            window = HeaderAssertions.select_page(application)
            assert window.content_stack.get_visible_child_name() == "page"
            assert window.back_button.get_sensitive()
            assert not window.forward_button.get_sensitive()

            window.back_button.emit("clicked")
            assert window.content_stack.get_visible_child_name() == "section"
            assert window.forward_button.get_sensitive()

            window.forward_button.emit("clicked")
            assert window.content_stack.get_visible_child_name() == "page"
            assert window.back_button.get_sensitive()
            assert not window.forward_button.get_sensitive()
        finally:
            self._harness.stop(application)

    def test_new_selection_truncates_forward_history(self) -> None:
        """Navigating after going back discards forward entries."""
        application = self._harness.start()
        try:
            window = HeaderAssertions.select_section(application)
            window = HeaderAssertions.select_page(application)
            window.back_button.emit("clicked")
            assert window.forward_button.get_sensitive()
            assert window.activate_action("win.go-back", None)
            HeaderAssertions.select(application, 4)
            assert not window.forward_button.get_sensitive()
        finally:
            self._harness.stop(application)

    def test_back_action_and_forward_action(self) -> None:
        """The window actions drive the same history as the buttons."""
        application = self._harness.start()
        try:
            window = HeaderAssertions.select_section(application)
            window = HeaderAssertions.select_page(application)
            assert window.activate_action("win.go-back", None)
            assert window.content_stack.get_visible_child_name() == "section"
            assert window.activate_action("win.go-forward", None)
            assert window.content_stack.get_visible_child_name() == "page"
        finally:
            self._harness.stop(application)

    def test_history_records_section_and_page_breadcrumbs(self) -> None:
        """Navigation titles and subtitles reflect the selected node."""
        application = self._harness.start()
        try:
            window = HeaderAssertions.select_section(application)
            assert window.content_title.get_title() == "Projects"
            assert window.content_title.get_subtitle() == "Projects"

            window = HeaderAssertions.select_page(application)
            assert window.content_title.get_title() == "Home"
            assert window.content_title.get_subtitle() == "basic"
        finally:
            self._harness.stop(application)


class TestParentNavigation:
    """Alt+Up opens the parent section of the current page or section."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = HeaderHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    @staticmethod
    def open_section_page(application: CartapacioApplication) -> CartapacioWindow:
        """Select Projects and activate its Roadmap child."""
        window = HeaderAssertions.select_section(application)
        row = window.section_list.get_row_at_index(1)
        assert isinstance(row, Adw.ActionRow)
        window.section_list.emit("row-activated", row)
        assert window.content_title.get_title() == "Roadmap"
        return window

    def test_go_parent_from_a_child_page(self) -> None:
        """Alt+Up returns from a child page to its section."""
        application = self._harness.start()
        try:
            window = self.open_section_page(application)
            assert window.activate_action("win.go-parent", None)
            assert window.content_title.get_title() == "Projects"
            assert window.content_stack.get_visible_child_name() == "section"
        finally:
            self._harness.stop(application)

    def test_go_parent_is_a_history_entry(self) -> None:
        """Going to the parent can be undone with Back."""
        application = self._harness.start()
        try:
            window = self.open_section_page(application)
            assert window.activate_action("win.go-parent", None)
            assert window.back_button.get_sensitive()
            window.back_button.emit("clicked")
            assert window.content_title.get_title() == "Roadmap"
            assert window.content_stack.get_visible_child_name() == "page"
        finally:
            self._harness.stop(application)

    def test_go_parent_at_the_root_does_nothing(self) -> None:
        """A root selection has no parent to open."""
        application = self._harness.start()
        try:
            window = HeaderAssertions.select_section(application)
            assert window.activate_action("win.go-parent", None)
            assert window.content_title.get_title() == "Projects"
            assert not window.back_button.get_sensitive()
        finally:
            self._harness.stop(application)


class TestHeaderOnLaunch:
    """Launching and changing vaults resets the header state."""

    def setup_method(self) -> None:
        """Create isolated settings."""
        self._harness = HeaderHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema."""
        self._harness.close()

    def test_no_vault_header(self) -> None:
        """The welcome state clears the subtitle and history controls."""
        application = self._harness.start_without_vault()
        try:
            window = self._harness.window(application)
            assert window.content_title.get_title() == "Cartapacio"
            assert window.content_title.get_subtitle() == ""
            assert not window.back_button.get_sensitive()
            assert not window.forward_button.get_sensitive()
        finally:
            self._harness.stop(application)

    def test_loading_a_vault_resets_history(self) -> None:
        """Loading a vault shows no selection and disables history."""
        application = self._harness.start()
        try:
            window = self._harness.window(application)
            assert window.set_vault(FixtureVaults.path("basic"))
            assert window.content_title.get_title() == "No Page Selected"
            assert window.content_title.get_subtitle() == ""
            assert not window.back_button.get_sensitive()
            assert not window.forward_button.get_sensitive()
        finally:
            self._harness.stop(application)
