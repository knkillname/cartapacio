# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""UI tests for the Rename Page dialog."""

import pathlib
import shutil
import tempfile
import uuid

import pytest

from cartapacio.app import CartapacioApplication
from cartapacio.bindings import Adw, Gtk
from cartapacio.cli import CommandOptions
from cartapacio.window import CartapacioWindow
from tests.support.glib import wait_until
from tests.support.settings import MemorySettingsFactory
from tests.support.vault import FixtureVaults

pytestmark = pytest.mark.ui

PROJECTS_INDEX = 0
HOME_INDEX = 3
W_INDEX = 5


class RenameHarness:
    """Start an isolated application with a writable fixture copy."""

    def __init__(self) -> None:
        """Create isolated settings and a writable vault copy."""
        self.factory = MemorySettingsFactory()
        self._directory = tempfile.TemporaryDirectory()
        self.vault = pathlib.Path(self._directory.name) / "basic"
        shutil.copytree(FixtureVaults.path("basic"), self.vault)
        home = self.vault / "Home.md"
        home.write_text(
            home.read_text(encoding="utf-8") + "\nSee [w](w.md) and [Child](w/Child.md).\n",
            encoding="utf-8",
        )

    def start(self) -> CartapacioApplication:
        """Register and activate the application."""
        application = CartapacioApplication(
            CommandOptions(vault=self.vault),
            application_id=f"io.github.knkillname.CartapacioRename{uuid.uuid4().hex}",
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


class TestRenamePageDialog:
    """The dialog previews and performs a rename."""

    def setup_method(self) -> None:
        """Create isolated settings and a writable vault."""
        self._harness = RenameHarness()

    def teardown_method(self) -> None:
        """Remove the temporary schema and vault."""
        self._harness.close()

    def open_dialog(self, application: CartapacioApplication) -> CartapacioWindow:
        """Select w and open the Rename dialog."""
        window = self._harness.select(application, W_INDEX)
        assert window.activate_action("win.rename-page", None)
        assert isinstance(window.rename_page_dialog, Adw.Dialog)
        return window

    def test_dialog_is_prefilled_with_impact(self) -> None:
        """The name is prefilled and the impact summary is shown."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.rename_page_name_entry is not None
            assert window.rename_page_name_entry.get_text() == "w"
            assert window.rename_page_preview is not None
            assert window.rename_page_preview.get_label() == "w.md"
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("W")
            assert window.rename_page_impact is not None
            impact = window.rename_page_impact.get_label() or ""
            assert "2 page(s)" in impact
            assert "link(s) will update" in impact
            assert window.rename_page_dialog is not None
            window.rename_page_dialog.close()
        finally:
            RenameHarness.stop(application)

    def test_invalid_name_disables_rename(self) -> None:
        """Invalid names cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("My Page")
            assert window.rename_page_button is not None
            assert not window.rename_page_button.get_sensitive()
            assert window.rename_page_error is not None
            assert window.rename_page_error.get_label()
            assert window.rename_page_dialog is not None
            window.rename_page_dialog.close()
        finally:
            RenameHarness.stop(application)

    def test_collision_disables_rename(self) -> None:
        """An existing destination cannot be submitted."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("Home")
            assert window.rename_page_button is not None
            assert not window.rename_page_button.get_sensitive()
            assert window.rename_page_error is not None
            assert "already exists" in window.rename_page_error.get_label()
            assert window.rename_page_dialog is not None
            window.rename_page_dialog.close()
        finally:
            RenameHarness.stop(application)

    def test_rename_updates_page_and_links(self) -> None:
        """Renaming updates the file, H1, inbound links, and toast."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("W")
            assert window.rename_page_button is not None
            assert window.rename_page_button.get_sensitive()
            window.rename_page_button.emit("clicked")
            assert wait_until(lambda: (self._harness.vault / "W.md").is_file())
            assert wait_until(lambda: not window.operation_busy)
            assert (self._harness.vault / "W" / "Child.md").is_file()
            assert not (self._harness.vault / "w.md").exists()
            text = (self._harness.vault / "W.md").read_text(encoding="utf-8")
            assert "# W" in text
            home = (self._harness.vault / "Home.md").read_text(encoding="utf-8")
            assert "W.md" in home
            assert "W/Child.md" in home
            assert window.content_title.get_title() == "W"
            assert window.last_toast is not None
            assert "links updated" in window.last_toast
        finally:
            RenameHarness.stop(application)

    def test_cancel_leaves_the_vault_unchanged(self) -> None:
        """Cancelling performs no rename."""
        application = self._harness.start()
        try:
            window = self.open_dialog(application)
            assert window.rename_page_name_entry is not None
            window.rename_page_name_entry.set_text("W")
            assert window.rename_page_dialog is not None
            window.rename_page_dialog.close()
            assert (self._harness.vault / "w.md").is_file()
            assert not (self._harness.vault / "W.md").exists()
        finally:
            RenameHarness.stop(application)

    def test_section_does_not_open_the_dialog(self) -> None:
        """The action is a no-op for sections."""
        application = self._harness.start()
        try:
            window = self._harness.select(application, PROJECTS_INDEX)
            assert window.activate_action("win.rename-page", None)
            assert window.rename_page_dialog is None
        finally:
            RenameHarness.stop(application)
