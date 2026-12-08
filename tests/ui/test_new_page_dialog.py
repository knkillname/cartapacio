# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the New Page dialog."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3


class NewPageHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioNewPage{uuid.uuid4().hex}",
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

    def select(self, application: CartapacioApplication, index: int) -> CartapacioWindow:
        """Select a sidebar row and return the window."""
        window = self.window(application)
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
        """Remove the temporary schema and vault copy."""
        self.factory.close()
        self._directory.cleanup()


class TestNewPageDialog:
    """The New Page dialog validates and creates pages."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = NewPageHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def open_dialog(self, application: CartapacioApplication) -> CartapacioWindow:
        """Open the New Page dialog."""
        window = self._harness.window(application)
        assert window.activate_action("win.new-page", None)
        assert isinstance(window.new_page_dialog, Adw.Dialog)
        return window

    def test_ctrl_n_is_registered(self) -> None:
        """Ctrl+N opens the New Page dialog."""
        application = self._harness.start()
        try:
            assert application.get_accels_for_action("win.new-page") == [
                "<Control>n",
            ]
        finally:
            NewPageHarness.stop(application)

    def test_dialog_opens(self) -> None:
        """The action presents an Adw.Dialog."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            assert window.new_page_location_combo is not None
            assert window.new_page_create_button is not None
            assert window.new_page_dialog is not None
            window.new_page_dialog.close()
        finally:
            NewPageHarness.stop(application)

    def test_invalid_name_disables_create(self) -> None:
        """Names with spaces cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("My Page")
            assert window.new_page_create_button is not None
            assert not window.new_page_create_button.get_sensitive()
            assert window.new_page_error is not None
            assert window.new_page_error.get_label()
            assert window.new_page_dialog is not None
            window.new_page_dialog.close()
        finally:
            NewPageHarness.stop(application)

    def test_collision_disables_create(self) -> None:
        """An existing page name cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Home")
            assert window.new_page_create_button is not None
            assert not window.new_page_create_button.get_sensitive()
            assert window.new_page_error is not None
            assert "already exists" in window.new_page_error.get_label()
            assert window.new_page_dialog is not None
            window.new_page_dialog.close()
        finally:
            NewPageHarness.stop(application)

    def test_create_page_opens_in_edit(self) -> None:
        """A created page opens in the editor and reports a toast."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Meeting_Notes")
            assert window.new_page_create_button is not None
            assert window.new_page_create_button.get_sensitive()
            window.new_page_create_button.emit("clicked")
            path = self._harness.vault / "Meeting_Notes.md"
            assert path.is_file()
            text = path.read_text(encoding="utf-8")
            assert "# Meeting_Notes" in text
            assert window.content_title.get_title() == "Meeting_Notes"
            assert window.page_page.get_visible_child_name() == "edit"
            assert window.last_toast == "Page Created"
        finally:
            NewPageHarness.stop(application)

    def test_discard_deletes_a_page_created_from_the_dialog(self) -> None:
        """Discard deletes a page created by the New Page dialog."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Meeting_Notes")
            assert window.new_page_create_button is not None
            window.new_page_create_button.emit("clicked")
            path = self._harness.vault / "Meeting_Notes.md"
            assert path.is_file()
            assert window.discard_edits()
            assert not path.exists()
            assert window.current_node is None
            assert window.last_toast == "Page Discarded"
        finally:
            NewPageHarness.stop(application)

    def test_cancel_does_not_create(self) -> None:
        """Closing the dialog leaves the vault unchanged."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Cancelled")
            assert window.new_page_dialog is not None
            window.new_page_dialog.close()
            assert not (self._harness.vault / "Cancelled.md").exists()
        finally:
            NewPageHarness.stop(application)

    def test_section_is_preselected_and_used(self) -> None:
        """A selected section is the default location."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            assert window.activate_action("win.new-page", None)
            combo = window.new_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            model = combo.get_model()
            assert isinstance(model, Gtk.StringList)
            selected = combo.get_selected()
            assert model.get_string(selected) == "Projects"
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Notes")
            assert window.new_page_create_button is not None
            window.new_page_create_button.emit("clicked")
            assert (self._harness.vault / "Projects" / "Notes.md").is_file()
        finally:
            NewPageHarness.stop(application)

    def test_new_child_page_uses_current_page(self) -> None:
        """The child action targets the current page namespace."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, HOME_INDEX)
            assert window.activate_action("win.new-child-page", None)
            combo = window.new_page_location_combo
            assert isinstance(combo, Adw.ComboRow)
            model = combo.get_model()
            assert isinstance(model, Gtk.StringList)
            assert model.get_string(combo.get_selected()) == "Home"
            assert window.new_page_name_entry is not None
            window.new_page_name_entry.set_text("Child")
            assert window.new_page_create_button is not None
            window.new_page_create_button.emit("clicked")
            assert (self._harness.vault / "Home" / "Child.md").is_file()
        finally:
            NewPageHarness.stop(application)
